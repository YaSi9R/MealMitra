
import express from "express"
import FoodItem from "../models/FoodItem.js"
import FoodRequest from "../models/FoodRequest.js"
import User from "../models/User.js"
import Notification from "../models/Notification.js"
import { calculateDistance } from "../utils/geospatialAlgorithm.js"
import { verifyToken } from "../middleware/auth.js"

const router = express.Router()

// Get available food items near receiver
router.get("/nearby-food", verifyToken, async (req, res) => {
  try {
    const receiverId = req.userId
    const radiusKm = Number(req.query.radiusKm || 10)

    if (!Number.isFinite(radiusKm) || radiusKm <= 0) {
      return res.status(400).json({
        message: "Please provide a valid search radius",
      })
    }

    const receiver = await User.findById(receiverId)

    if (!receiver || receiver.role !== "receiver") {
      return res.status(403).json({
        message: "Only receivers can view food",
      })
    }

    const coordinates = receiver.location?.coordinates

    if (!Array.isArray(coordinates) || coordinates.length !== 2) {
      return res.status(400).json({
        message: "Receiver location is missing",
      })
    }

    const foodItems = await FoodItem.find({
      status: "available",
      expiryTime: { $gt: new Date() },
      pickupLocation: {
        $near: {
          $geometry: {
            type: "Point",
            coordinates,
          },
          $maxDistance: radiusKm * 1000,
        },
      },
    })
      .populate("donorId", "name organizationName phone location")
      .sort({ createdAt: -1 })

    const itemsWithDistance = foodItems.map((item) => ({
      ...item.toObject(),
      distance: calculateDistance(
        coordinates,
        item.pickupLocation.coordinates
      ),
    }))

    res.json(itemsWithDistance)
  } catch (error) {
    console.error("Error fetching nearby food:", error)

    res.status(500).json({
      message: "Failed to fetch food items",
      error: error.message,
    })
  }
})

// Request food item
router.post("/request-food", verifyToken, async (req, res) => {
  let reservedFoodItemId = null

  try {
    const {
      foodItemId,
      requestedQuantity,
      requestedUnit,
      pickupTime,
      notes,
    } = req.body

    const receiverId = req.userId
    const quantity = Number(requestedQuantity)
    const parsedPickupTime = new Date(pickupTime)

    // Validate quantity
    if (!Number.isFinite(quantity) || quantity <= 0) {
      return res.status(400).json({
        message: "Requested quantity must be greater than zero",
      })
    }

    if (!requestedUnit || !pickupTime || Number.isNaN(parsedPickupTime.getTime())) {
      return res.status(400).json({
        message: "Please provide a valid pickup time and unit",
      })
    }

    // Find receiver
    const receiver = await User.findById(receiverId)

    if (!receiver || receiver.role !== "receiver") {
      return res.status(403).json({
        message: "Only receivers can request food",
      })
    }

    // Find food item
    const existingFoodItem = await FoodItem.findById(foodItemId)

    if (!existingFoodItem) {
      return res.status(404).json({
        message: "Food item not found",
      })
    }

    // Check expiry
    if (
      !existingFoodItem.expiryTime ||
      existingFoodItem.expiryTime <= new Date()
    ) {
      return res.status(400).json({
        message: "This food item has expired",
      })
    }

    // Check availability
    if (existingFoodItem.status !== "available") {
      return res.status(409).json({
        message: "This food item is no longer available",
      })
    }

    // Validate requested quantity and unit
    if (quantity > Number(existingFoodItem.quantity)) {
      return res.status(400).json({
        message: `Only ${existingFoodItem.quantity} ${existingFoodItem.unit} available`,
      })
    }

    if (
      requestedUnit.trim().toLowerCase() !==
      existingFoodItem.unit.trim().toLowerCase()
    ) {
      return res.status(400).json({
        message: "Requested unit does not match the food item's unit",
      })
    }

    if (
      !receiver.location?.coordinates ||
      !existingFoodItem.pickupLocation?.coordinates
    ) {
      return res.status(400).json({
        message: "Location information is missing",
      })
    }

    // Atomically reserve the food item.
    // Only one receiver can change it from available to requested.
    const foodItem = await FoodItem.findOneAndUpdate(
      {
        _id: foodItemId,
        status: "available",
        expiryTime: { $gt: new Date() },
        quantity: { $gte: quantity },
      },
      {
        $set: {
          status: "requested",
          updatedAt: new Date(),
        },
      },
      { new: true }
    )

    if (!foodItem) {
      return res.status(409).json({
        message: "This food item has already been requested or is no longer available",
      })
    }

    reservedFoodItemId = foodItem._id

    // Create food request
    const foodRequest = new FoodRequest({
      foodItemId: foodItem._id,
      receiverId,
      donorId: foodItem.donorId,
      requestedQuantity: quantity,
      requestedUnit: requestedUnit.trim(),
      pickupTime: parsedPickupTime,
      notes,
    })

    await foodRequest.save()

    // Calculate distance
    const distance = calculateDistance(
      receiver.location.coordinates,
      foodItem.pickupLocation.coordinates
    )

    // Create donor notification
    try {
      const notification = new Notification({
        recipientId: foodItem.donorId,
        foodItemId: foodItem._id,
        donorId: foodItem.donorId,
        type: "food-claimed",
        title: "New Food Request Received",
        message: `${receiver.organizationName || receiver.name} has requested ${quantity} ${requestedUnit} of your "${foodItem.title}".`,
        distance: Number(distance.toFixed(2)),
        radiusWave: 1,
      })

      await notification.save()

      const io = req.app.get("io")

      if (io) {
        io.to(`user-${foodItem.donorId}`).emit("new-notification", {
          id: notification._id,
          title: notification.title,
          message: notification.message,
          distance: notification.distance,
          foodItem: {
            id: foodItem._id,
            title: foodItem.title,
            category: foodItem.category,
            quantity: foodItem.quantity,
            unit: foodItem.unit,
          },
          receiver: {
            id: receiver._id,
            name: receiver.organizationName || receiver.name,
            address: receiver.location.address,
          },
        })
      }
    } catch (notificationError) {
      console.error("Request notification failed:", notificationError)
    }

    reservedFoodItemId = null

    res.status(201).json({
      message: "Food request created successfully",
      foodRequest,
    })
  } catch (error) {
    // Restore availability if request creation failed after reservation
    if (reservedFoodItemId) {
      await FoodItem.updateOne(
        {
          _id: reservedFoodItemId,
          status: "requested",
        },
        {
          $set: {
            status: "available",
            updatedAt: new Date(),
          },
        }
      )
    }

    console.error("Error creating food request:", error)

    res.status(500).json({
      message: "Failed to request food",
      error: error.message,
    })
  }
})

// Cancel a pending food request
router.put("/request/:requestId/cancel", verifyToken, async (req, res) => {
  try {
    const receiverId = req.userId
    const { requestId } = req.params

    const receiver = await User.findById(receiverId)

    if (!receiver || receiver.role !== "receiver") {
      return res.status(403).json({
        message: "Only receivers can cancel requests",
      })
    }

    // Only the owner can cancel their own pending request
    const foodRequest = await FoodRequest.findOneAndUpdate(
      {
        _id: requestId,
        receiverId,
        status: "pending",
      },
      {
        $set: {
          status: "cancelled",
          updatedAt: new Date(),
        },
      },
      { new: true }
    )

    if (!foodRequest) {
      const existingRequest = await FoodRequest.findOne({
        _id: requestId,
        receiverId,
      })

      if (!existingRequest) {
        return res.status(404).json({
          message: "Request not found",
        })
      }

      return res.status(400).json({
        message: "Only pending requests can be cancelled",
      })
    }

    // Restore food availability only if it is still reserved
    const foodItem = await FoodItem.findOne({
      _id: foodRequest.foodItemId,
      status: "requested",
    })

    if (foodItem) {
      foodItem.status =
        foodItem.expiryTime > new Date() ? "available" : "expired"

      foodItem.updatedAt = new Date()
      await foodItem.save()
    }

    // Notify donor
    try {
      const notification = new Notification({
        recipientId: foodRequest.donorId,
        foodItemId: foodRequest.foodItemId,
        donorId: foodRequest.donorId,
        type: "request-cancelled",
        title: "Food Request Cancelled",
        message: `${receiver.organizationName || receiver.name} cancelled their request for "${foodItem?.title || "food"}".`,
        distance: 0,
        radiusWave: 0,
      })

      await notification.save()

      const io = req.app.get("io")

      if (io) {
        io.to(`user-${foodRequest.donorId}`).emit("new-notification", {
          id: notification._id,
          title: notification.title,
          message: notification.message,
          distance: 0,
        })
      }
    } catch (notificationError) {
      console.error("Cancellation notification failed:", notificationError)
    }

    res.json({
      message: "Food request cancelled successfully",
      foodRequest,
    })
  } catch (error) {
    console.error("Error cancelling food request:", error)

    res.status(500).json({
      message: "Failed to cancel request",
      error: error.message,
    })
  }
})

// Get receiver's requests
router.get("/my-requests", verifyToken, async (req, res) => {
  try {
    const receiverId = req.userId

    const requests = await FoodRequest.find({ receiverId })
      .populate("foodItemId")
      .populate("donorId", "name organizationName phone")
      .sort({ createdAt: -1 })

    res.json(requests)
  } catch (error) {
    console.error("Error fetching receiver requests:", error)

    res.status(500).json({
      message: "Failed to fetch requests",
      error: error.message,
    })
  }
})

export default router
