
import express from "express"
import FoodItem from "../models/FoodItem.js"
import User from "../models/User.js"
import FoodRequest from "../models/FoodRequest.js"
import Notification from "../models/Notification.js"
import { expandingRadiusNotificationAlgorithm } from "../utils/geospatialAlgorithm.js"
import { verifyToken } from "../middleware/auth.js"

const router = express.Router()

// Post food item
router.post("/post-food", verifyToken, async (req, res) => {
  try {
    const {
      title,
      description,
      category,
      quantity,
      unit,
      expiryTime,
      latitude,
      longitude,
      address,
      images,
    } = req.body

    if (req.userRole !== "donor") {
      return res.status(403).json({
        message: "Only donors can post food",
      })
    }

    if (!Number.isFinite(Number(quantity)) || Number(quantity) <= 0) {
      return res.status(400).json({
        message: "Quantity must be greater than zero",
      })
    }

    const parsedExpiryTime = new Date(expiryTime)

    if (!expiryTime || Number.isNaN(parsedExpiryTime.getTime())) {
      return res.status(400).json({
        message: "Please provide a valid expiry date",
      })
    }

    if (parsedExpiryTime <= new Date()) {
      return res.status(400).json({
        message: "Expiry date must be in the future",
      })
    }

    const foodItem = new FoodItem({
      donorId: req.userId,
      title,
      description,
      category,
      quantity,
      unit,
      expiryTime: parsedExpiryTime,
      pickupLocation: {
        type: "Point",
        coordinates: [longitude, latitude],
        address,
      },
      images: images || [],
    })

    await foodItem.save()

    const donor = await User.findById(req.userId)
    const io = req.app.get("io")

    expandingRadiusNotificationAlgorithm(foodItem, donor, io)

    res.status(201).json({
      message: "Food item posted successfully",
      foodItem,
    })
  } catch (error) {
    console.error("Error in posting food:", error)

    res.status(500).json({
      message: "Server error",
      error: error.message,
    })
  }
})

// Get donor's food items
router.get("/my-items", verifyToken, async (req, res) => {
  try {
    const donorId = req.userId

    const foodItems = await FoodItem.find({ donorId })
      .sort({ createdAt: -1 })

    res.json(foodItems)
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch items",
      error: error.message,
    })
  }
})

// Update food item status
router.put("/item/:id/status", verifyToken, async (req, res) => {
  try {
    const { status } = req.body

    const foodItem = await FoodItem.findOneAndUpdate(
      {
        _id: req.params.id,
        donorId: req.userId,
      },
      {
        status,
        updatedAt: new Date(),
      },
      { new: true }
    )

    if (!foodItem) {
      return res.status(404).json({
        message: "Food item not found",
      })
    }

    res.json(foodItem)
  } catch (error) {
    res.status(500).json({
      message: "Failed to update status",
      error: error.message,
    })
  }
})

// Get requests received by donor
router.get("/requests", verifyToken, async (req, res) => {
  try {
    if (req.userRole !== "donor") {
      return res.status(403).json({
        message: "Only donors can view requests",
      })
    }

    const requests = await FoodRequest.find({
      donorId: req.userId,
    })
      .populate("foodItemId")
      .populate(
        "receiverId",
        "name organizationName phone location organizationType"
      )
      .sort({ createdAt: -1 })

    res.json(requests)
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch requests",
      error: error.message,
    })
  }
})

// Update request status: accept, reject, or complete
router.put("/request/:requestId/status", verifyToken, async (req, res) => {
  try {
    const { status } = req.body

    if (req.userRole !== "donor") {
      return res.status(403).json({
        message: "Only donors can update requests",
      })
    }

    if (!["accepted", "rejected", "completed"].includes(status)) {
      return res.status(400).json({
        message: "Invalid request status",
      })
    }

    // Find only requests belonging to this donor
    const existingRequest = await FoodRequest.findOne({
      _id: req.params.requestId,
      donorId: req.userId,
    })

    if (!existingRequest) {
      return res.status(404).json({
        message: "Request not found",
      })
    }

    // Define permitted status transitions
    let expectedStatus

    if (status === "accepted" || status === "rejected") {
      expectedStatus = "pending"
    } else if (status === "completed") {
      expectedStatus = "accepted"
    }

    if (existingRequest.status !== expectedStatus) {
      return res.status(409).json({
        message: `This request cannot be ${status}. Current status: ${existingRequest.status}`,
      })
    }

    // Atomically update the request to prevent conflicting actions
    const request = await FoodRequest.findOneAndUpdate(
      {
        _id: req.params.requestId,
        donorId: req.userId,
        status: expectedStatus,
      },
      {
        $set: {
          status,
          updatedAt: new Date(),
        },
      },
      { new: true }
    )

    if (!request) {
      return res.status(409).json({
        message: "This request has already been updated",
      })
    }

    const foodItem = await FoodItem.findById(request.foodItemId)

    if (status === "accepted") {
      // Food must still be reserved for this request
      if (
        !foodItem ||
        foodItem.status !== "requested" ||
        foodItem.expiryTime <= new Date()
      ) {
        // Restore request to pending if food cannot be accepted
        await FoodRequest.updateOne(
          { _id: request._id, status: "accepted" },
          {
            $set: {
              status: "pending",
              updatedAt: new Date(),
            },
          }
        )

        return res.status(409).json({
          message: "This food item is no longer available",
        })
      }

      foodItem.status = "claimed"
      foodItem.updatedAt = new Date()
      await foodItem.save()
    }

    if (status === "rejected" && foodItem) {
      // Restore availability only when the item is still reserved
      if (foodItem.status === "requested") {
        foodItem.status =
          foodItem.expiryTime > new Date() ? "available" : "expired"

        foodItem.updatedAt = new Date()
        await foodItem.save()
      }
    }

    // Create notification for receiver
    let notificationType = "request-accepted"
    let title = "Request Accepted"
    let message = `Your request for ${foodItem?.title || "food"} was accepted.`

    if (status === "rejected") {
      notificationType = "request-rejected"
      title = "Request Rejected"
      message = `Your request for ${foodItem?.title || "food"} was rejected.`
    }

    if (status === "completed") {
      notificationType = "food-claimed"
      title = "Donation Completed"
      message = `Thank you! The donation of ${foodItem?.title || "food"} has been marked as completed.`
    }

    const notification = new Notification({
      recipientId: request.receiverId,
      foodItemId: request.foodItemId,
      donorId: req.userId,
      type: notificationType,
      title,
      message,
      distance: 0,
      radiusWave: 0,
    })

    await notification.save()

    // Send real-time notification
    const io = req.app.get("io")

    if (io) {
      io.to(`user-${request.receiverId}`).emit("new-notification", {
        id: notification._id,
        title: notification.title,
        message: notification.message,
        distance: 0,
        foodItem: {
          id: foodItem?._id,
          title: foodItem?.title,
          category: foodItem?.category,
          quantity: foodItem?.quantity,
          unit: foodItem?.unit,
        },
        donor: {
          id: req.userId,
          name: "Donor",
        },
      })
    }

    res.json({
      message: `Request status updated to ${status}`,
      request,
    })
  } catch (error) {
    console.error("Error updating request status:", error)

    res.status(500).json({
      message: "Failed to update request",
      error: error.message,
    })
  }
})

// Get all receivers for donor map
router.get("/receivers", verifyToken, async (req, res) => {
  try {
    if (req.userRole !== "donor") {
      return res.status(403).json({
        message: "Only donors can fetch receivers list",
      })
    }

    const receivers = await User.find({
      role: "receiver",
    }).select(
      "name organizationName phone location organizationType description"
    )

    res.json(receivers)
  } catch (error) {
    res.status(500).json({
      message: "Failed to fetch receivers",
      error: error.message,
    })
  }
})

export default router
