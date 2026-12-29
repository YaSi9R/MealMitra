
"use client"

import type React from "react"
import { useState, useEffect } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card } from "@/components/ui/card"
import {
  Leaf,
  Mail,
  Lock,
  User,
  MapPin,
  ArrowLeft,
  LocateFixed,
} from "lucide-react"
import { useAuth } from "@/hooks/useAuth"

export default function SignupPage() {
  const searchParams = useSearchParams()
  const { register, loading, error, sendOTP } = useAuth()

  const [otpSent, setOtpSent] = useState(false)
  const [sendingOtp, setSendingOtp] = useState(false)

  const [locationLoading, setLocationLoading] = useState(false)
  const [locationObtained, setLocationObtained] = useState(false)
  const [locationError, setLocationError] = useState("")

  // Role selection
  const [role, setRole] = useState<"donor" | "receiver">("donor")
  const [hydrated, setHydrated] = useState(false)

  useEffect(() => {
    const queryRole = searchParams.get("role")

    if (queryRole === "receiver" || queryRole === "donor") {
      setRole(queryRole)
    }

    setHydrated(true)
  }, [searchParams])

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
    phone: "",
    latitude: "",
    longitude: "",
    address: "",
    organizationName: "",
    organizationType: "",
    otp: "",
  })

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }))
  }


  // Get current GPS location and convert it into a readable address
const handleGetLocation = () => {
  setLocationError("")
  setLocationObtained(false)

  if (!navigator.geolocation) {
    setLocationError("Geolocation is not supported by your browser.")
    return
  }

  setLocationLoading(true)

  navigator.geolocation.getCurrentPosition(
    async (position) => {
      const latitude = position.coords.latitude
      const longitude = position.coords.longitude

      // Save GPS coordinates first
      setFormData((prev) => ({
        ...prev,
        latitude: latitude.toString(),
        longitude: longitude.toString(),
      }))

      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${latitude}&lon=${longitude}&addressdetails=1`
        )

        if (!response.ok) {
          throw new Error("Address lookup failed.")
        }

        const data = await response.json()
        const readableAddress = data.display_name

        if (!readableAddress) {
          throw new Error("No readable address was found.")
        }

        setFormData((prev) => ({
          ...prev,
          latitude: latitude.toString(),
          longitude: longitude.toString(),
          address: readableAddress,
        }))

        setLocationObtained(true)
        setLocationError("")
      } catch (error) {
        console.error("Reverse geocoding error:", error)

        setLocationObtained(true)
        setLocationError(
          "GPS coordinates obtained, but the address could not be retrieved. Please enter your address manually."
        )
      } finally {
        setLocationLoading(false)
      }
    },
    (error) => {
      let message = "Unable to retrieve your location."

      if (error.code === error.PERMISSION_DENIED) {
        message =
          "Location permission denied. Please allow location access in your browser."
      } else if (error.code === error.POSITION_UNAVAILABLE) {
        message =
          "Your current location is unavailable. Please try again."
      } else if (error.code === error.TIMEOUT) {
        message =
          "Location request timed out. Please try again."
      }

      setLocationError(message)
      setLocationLoading(false)
    },
    {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0,
    }
  )
}
  // Send OTP
  const handleSendOTP = async () => {
    if (!formData.email) {
      alert("Please enter your email first")
      return
    }

    setSendingOtp(true)

    try {
      const success = await sendOTP(formData.email)

      if (success) {
        setOtpSent(true)
        alert("OTP sent to your email (check server console)")
      }
    } finally {
      setSendingOtp(false)
    }
  }

  // Signup
  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault()

    // Validate GPS coordinates
    const latitude = Number(formData.latitude)
    const longitude = Number(formData.longitude)

    if (
      formData.latitude.trim() === "" ||
      formData.longitude.trim() === "" ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      setLocationError(
        "Please obtain a valid GPS location before creating your account."
      )
      return
    }

    setLocationError("")

    // Validate password
    if (formData.password !== formData.confirmPassword) {
      alert("Passwords do not match")
      return
    }

    // Validate address
    if (!formData.address.trim()) {
      setLocationError("Please enter your address.")
      return
    }

    // Register user
    await register({
      name: formData.name,
      email: formData.email,
      password: formData.password,
      role,
      phone: formData.phone,
      latitude,
      longitude,
      address: formData.address.trim(),
      organizationName:
        role === "donor" ? formData.organizationName : undefined,
      organizationType:
        role === "receiver" ? formData.organizationType : undefined,
      otp: formData.otp,
    })
  }

  // Avoid hydration mismatch
  if (!hydrated) return null

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-blue-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md">

        <Link
          href="/"
          className="flex items-center gap-2 mb-8 text-emerald-600 hover:text-emerald-700"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Home
        </Link>

        <Card className="border-emerald-100 shadow-lg">
          <div className="p-8">

            <div className="flex items-center justify-center gap-2 mb-8">
              <Leaf className="w-8 h-8 text-emerald-600" />
              <h1 className="text-2xl font-bold bg-gradient-to-r from-emerald-600 to-blue-600 bg-clip-text text-transparent">
                MealMitra
              </h1>
            </div>

            <h2 className="text-2xl font-bold text-gray-900 mb-2 text-center">
              Create Account
            </h2>

            <p className="text-gray-600 text-center mb-6">
              Join our community today
            </p>

            {error && (
              <div className="mb-4 p-3 bg-red-100 text-red-700 rounded-lg text-sm">
                {error}
              </div>
            )}

            {/* Role Selection */}
            <div className="flex gap-3 mb-6">
              {[
                { value: "donor", label: "I'm a Donor" },
                { value: "receiver", label: "I'm a Receiver" },
              ].map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() =>
                    setRole(option.value as "donor" | "receiver")
                  }
                  className={`flex-1 py-2 px-4 rounded-lg font-medium transition-all ${
                    role === option.value
                      ? "bg-emerald-600 text-white"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <form
              onSubmit={handleSignup}
              className="space-y-3 max-h-96 overflow-y-auto"
            >

              {/* Full Name */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Full Name
                </label>

                <div className="relative">
                  <User className="absolute left-3 top-3 w-5 h-5 text-gray-400" />

                  <Input
                    type="text"
                    name="name"
                    placeholder="John Doe"
                    value={formData.name}
                    onChange={handleChange}
                    className="pl-10 border-emerald-200 focus:border-emerald-500"
                    required
                  />
                </div>
              </div>

              {/* Email */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Email Address
                </label>

                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Mail className="absolute left-3 top-3 w-5 h-5 text-gray-400" />

                    <Input
                      type="email"
                      name="email"
                      placeholder="you@example.com"
                      value={formData.email}
                      onChange={handleChange}
                      className="pl-10 border-emerald-200 focus:border-emerald-500"
                      required
                    />
                  </div>

                  <Button
                    type="button"
                    onClick={handleSendOTP}
                    disabled={sendingOtp || otpSent}
                    className="bg-emerald-100 text-emerald-700 hover:bg-emerald-200"
                  >
                    {otpSent
                      ? "Sent"
                      : sendingOtp
                      ? "..."
                      : "Send OTP"}
                  </Button>
                </div>
              </div>

              {/* OTP */}
              {otpSent && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Verification Code (OTP)
                  </label>

                  <div className="relative">
                    <Lock className="absolute left-3 top-3 w-5 h-5 text-gray-400" />

                    <Input
                      type="text"
                      name="otp"
                      placeholder="6-digit code"
                      value={formData.otp}
                      onChange={handleChange}
                      className="pl-10 border-emerald-200 focus:border-emerald-500"
                      maxLength={6}
                      required
                    />
                  </div>
                </div>
              )}

              {/* Phone */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Phone
                </label>

                <Input
                  type="tel"
                  name="phone"
                  placeholder="+91 9876543210"
                  value={formData.phone}
                  onChange={handleChange}
                  className="border-emerald-200 focus:border-emerald-500"
                  required
                />
              </div>

              {/* Address and GPS */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Address
                </label>

                <div className="relative">
                  <MapPin className="absolute left-3 top-3 w-5 h-5 text-gray-400" />

                  <Input
                    type="text"
                    name="address"
                    placeholder="City, Country"
                    value={formData.address}
                    onChange={handleChange}
                    className="pl-10 border-emerald-200 focus:border-emerald-500"
                    required
                  />
                </div>

                <Button
                  type="button"
                  onClick={handleGetLocation}
                  disabled={locationLoading}
                  variant="outline"
                  className="w-full mt-3"
                >
                  <LocateFixed className="w-4 h-4 mr-2" />
                  {locationLoading
                    ? "Getting location..."
                    : "Use My Current Location"}
                </Button>

                {locationObtained && (
                  <p className="text-sm text-emerald-600 mt-2">
                    ✓ GPS location obtained successfully.
                  </p>
                )}

                {locationError && (
                  <p className="text-sm text-red-600 mt-2">
                    {locationError}
                  </p>
                )}
              </div>

              {/* Donor Organization */}
              {role === "donor" && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Organization Name
                  </label>

                  <Input
                    type="text"
                    name="organizationName"
                    placeholder="Restaurant / NGO / Store"
                    value={formData.organizationName}
                    onChange={handleChange}
                    className="border-emerald-200 focus:border-emerald-500"
                    required
                  />
                </div>
              )}

              {/* Receiver Organization */}
              {role === "receiver" && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Organization Type
                  </label>

                  <select
                    name="organizationType"
                    value={formData.organizationType}
                    onChange={handleChange}
                    className="w-full px-3 py-2 border border-emerald-200 rounded-lg focus:border-emerald-500"
                    required
                  >
                    <option value="">Select type</option>
                    <option value="NGO">NGO</option>
                    <option value="Shelter">Shelter</option>
                    <option value="Food Bank">Food Bank</option>
                    <option value="Community Kitchen">
                      Community Kitchen
                    </option>
                  </select>
                </div>
              )}

              {/* Password */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Password
                </label>

                <div className="relative">
                  <Lock className="absolute left-3 top-3 w-5 h-5 text-gray-400" />

                  <Input
                    type="password"
                    name="password"
                    placeholder="••••••••"
                    value={formData.password}
                    onChange={handleChange}
                    className="pl-10 border-emerald-200 focus:border-emerald-500"
                    required
                  />
                </div>
              </div>

              {/* Confirm Password */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Confirm Password
                </label>

                <div className="relative">
                  <Lock className="absolute left-3 top-3 w-5 h-5 text-gray-400" />

                  <Input
                    type="password"
                    name="confirmPassword"
                    placeholder="••••••••"
                    value={formData.confirmPassword}
                    onChange={handleChange}
                    className="pl-10 border-emerald-200 focus:border-emerald-500"
                    required
                  />
                </div>
              </div>

              {/* Terms and Conditions */}
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1 rounded border-gray-300"
                  required
                />

                <span className="text-gray-600">
                  I agree to the Terms of Service and Privacy Policy
                </span>
              </label>

              {/* Submit */}
              <Button
                type="submit"
                disabled={loading || locationLoading}
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {loading ? "Creating Account..." : "Create Account"}
              </Button>

            </form>

            <div className="mt-6 pt-6 border-t border-gray-200">
              <p className="text-center text-gray-600">
                Already have an account?{" "}

                <Link
                  href="/auth/login"
                  className="text-emerald-600 hover:text-emerald-700 font-semibold"
                >
                  Sign in
                </Link>
              </p>
            </div>

          </div>
        </Card>
      </div>
    </div>
  )
}
