
import express from "express"
import jwt from "jsonwebtoken"
import User from "../models/User.js"
import OTP from "../models/OTP.js"

const router = express.Router()

// Validate latitude and longitude
const validateCoordinates = (latitude, longitude) => {
  if (
    latitude === undefined ||
    latitude === null ||
    latitude === "" ||
    longitude === undefined ||
    longitude === null ||
    longitude === ""
  ) {
    return false
  }

  const lat = Number(latitude)
  const lng = Number(longitude)

  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  )
}

// Format user data for frontend
const formatUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  phone: user.phone,
  location: user.location,
  organizationName: user.organizationName,
  organizationType: user.organizationType,
})

// Send OTP
router.post("/send-otp", async (req, res) => {
  try {
    const { email } = req.body

    if (!email) {
      return res.status(400).json({ message: "Email is required" })
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString()

    // Save OTP in database
    await OTP.findOneAndUpdate(
      { email },
      { otp, createdAt: new Date() },
      { upsert: true, new: true }
    )

    // Log OTP to console
    console.log("\n------------------------------")
    console.log(`OTP for ${email}: ${otp}`)
    console.log("------------------------------\n")

    return res.status(200).json({
      message: "OTP sent successfully",
    })
  } catch (error) {
    console.error("Error sending OTP:", error)

    return res.status(500).json({
      message: "Error sending OTP",
      error: error.message,
    })
  }
})

// Register route
router.post("/register", async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      role,
      phone,
      latitude,
      longitude,
      address,
      organizationName,
      organizationType,
      otp,
    } = req.body

    // Validate required fields
    if (!name || !email || !password || !role || !otp) {
      return res.status(400).json({
        message: "Please provide all required registration details.",
      })
    }

    if (!["donor", "receiver"].includes(role)) {
      return res.status(400).json({
        message: "Invalid user role.",
      })
    }

    // Validate location coordinates
    if (!validateCoordinates(latitude, longitude)) {
      return res.status(400).json({
        message: "Please provide a valid GPS location before registering.",
      })
    }

    if (!address || !address.trim()) {
      return res.status(400).json({
        message: "Please provide your location address.",
      })
    }

    // Verify OTP
    const otpRecord = await OTP.findOne({ email, otp })

    if (!otpRecord) {
      return res.status(400).json({
        message: "Invalid or expired OTP",
      })
    }

    // Check existing user
    const existing = await User.findOne({ email })

    if (existing) {
      return res.status(400).json({
        message: "User already exists",
      })
    }

    const lat = Number(latitude)
    const lng = Number(longitude)

    // Create user
    const user = new User({
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password,
      role,
      phone,
      location: {
        type: "Point",
        coordinates: [lng, lat],
        address: address.trim(),
      },
      organizationName,
      organizationType,
    })

    await user.save()

    // Delete OTP after successful registration
    await OTP.deleteOne({ _id: otpRecord._id })

    // Generate JWT
    const token = jwt.sign(
      {
        userId: user._id,
        role: user.role,
      },
      process.env.JWT_SECRET || "secret_key",
      { expiresIn: "7d" }
    )

    return res.status(201).json({
      message: "User registered successfully",
      token,
      user: formatUser(user),
    })
  } catch (error) {
    console.error("Error in /api/auth/register:", error)

    return res.status(500).json({
      message: "Server error",
      error: error.message,
    })
  }
})

// Login route
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body

    if (!email || !password) {
      return res.status(400).json({
        message: "Email and password are required",
      })
    }

    const user = await User.findOne({
      email: email.trim().toLowerCase(),
    })

    if (!user) {
      return res.status(404).json({
        message: "User not found",
      })
    }

    const isMatch = await user.comparePassword(password)

    if (!isMatch) {
      return res.status(400).json({
        message: "Invalid credentials",
      })
    }

    // Generate JWT
    const token = jwt.sign(
      {
        userId: user._id,
        role: user.role,
      },
      process.env.JWT_SECRET || "secret_key",
      { expiresIn: "7d" }
    )

    return res.status(200).json({
      message: "Login successful",
      token,
      user: formatUser(user),
    })
  } catch (error) {
    console.error("Login error:", error)

    return res.status(500).json({
      message: "Server error",
      error: error.message,
    })
  }
})

export default router
