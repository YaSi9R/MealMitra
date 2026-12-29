
"use client"

import type React from "react"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { X, MapPin, LocateFixed } from "lucide-react"

interface PostFoodModalProps {
  onClose: () => void
  onSubmit: (data: any) => void
}

export default function PostFoodModal({ onClose, onSubmit }: PostFoodModalProps) {
  const [loading, setLoading] = useState(false)
  const [locationLoading, setLocationLoading] = useState(false)
  const [locationError, setLocationError] = useState("")
  const [locationObtained, setLocationObtained] = useState(false)

  const [formData, setFormData] = useState({
    title: "",
    quantity: "",
    unit: "kg",
    category: "Vegetables",
    expiryTime: "",
    address: "",
    description: "",
    latitude: "",
    longitude: "",
  })

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target

    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }))

    if (name === "latitude" || name === "longitude") {
      setLocationObtained(false)
    }
  }

  // Get donor's current GPS location
  const handleGetLocation = () => {
    setLocationError("")

    if (!navigator.geolocation) {
      setLocationError("Geolocation is not supported by your browser.")
      return
    }

    setLocationLoading(true)

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const latitude = position.coords.latitude
        const longitude = position.coords.longitude

        setFormData((prev) => ({
          ...prev,
          latitude: latitude.toString(),
          longitude: longitude.toString(),
        }))

        setLocationObtained(true)
        setLocationLoading(false)
      },
      (error) => {
        let message = "Unable to retrieve your location."

        if (error.code === error.PERMISSION_DENIED) {
          message = "Location permission denied. Please allow location access in your browser."
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          message = "Your current location is unavailable. Please try again."
        } else if (error.code === error.TIMEOUT) {
          message = "Location request timed out. Please try again."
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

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
      setLocationError("Please obtain a valid GPS location before posting food.")
      return
    }

    if (!formData.address.trim()) {
      setLocationError("Please enter the pickup address.")
      return
    }

    const expiryDate = new Date(formData.expiryTime)

    if (!formData.expiryTime || Number.isNaN(expiryDate.getTime())) {
      setLocationError("Please enter a valid expiry date.")
      return
    }

    if (expiryDate <= new Date()) {
      setLocationError("Expiry time must be in the future.")
      return
    }

    setLoading(true)
    setLocationError("")

    try {
      await onSubmit({
        title: formData.title,
        description: formData.description,
        category: formData.category,
        quantity: parseInt(formData.quantity),
        unit: formData.unit,
        expiryTime: expiryDate.toISOString(),
        latitude,
        longitude,
        address: formData.address.trim(),
      })
    } catch (error) {
      console.error("Error posting food:", error)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl max-w-md w-full max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-gray-200 p-6 flex items-center justify-between">
          <h2 className="text-2xl font-bold text-gray-900">Post Food Item</h2>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
            <X className="w-6 h-6" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Food Name</label>
            <Input
              type="text"
              name="title"
              placeholder="e.g., Fresh Vegetables"
              value={formData.title}
              onChange={handleChange}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Quantity</label>
              <Input
                type="number"
                name="quantity"
                placeholder="50"
                value={formData.quantity}
                onChange={handleChange}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Unit</label>
              <select
                name="unit"
                value={formData.unit}
                onChange={handleChange}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-emerald-500"
              >
                <option value="kg">kg</option>
                <option value="liters">liters</option>
                <option value="pieces">pieces</option>
                <option value="boxes">boxes</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Category</label>
            <select
              name="category"
              value={formData.category}
              onChange={handleChange}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-emerald-500"
            >
              <option value="Cooked">Cooked Food</option>
              <option value="Raw">Raw</option>
              <option value="Packaged">Packaged</option>
              <option value="Bakery">Bakery</option>
              <option value="Dairy">Dairy</option>
              <option value="Fruits">Fruits</option>
              <option value="Vegetables">Vegetables</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Expiry Time</label>
            <Input
              type="datetime-local"
              name="expiryTime"
              value={formData.expiryTime}
              onChange={handleChange}
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Pickup Location</label>
            <div className="relative">
              <MapPin className="absolute left-3 top-3 w-5 h-5 text-gray-400" />
              <Input
                type="text"
                name="address"
                placeholder="Pickup location address"
                value={formData.address}
                onChange={handleChange}
                className="pl-10"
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
              {locationLoading ? "Getting location..." : "Use My Current Location"}
            </Button>

            {locationObtained && (
              <p className="text-sm text-emerald-600 mt-2">
                ✓ GPS location obtained successfully.
              </p>
            )}

            {locationError && (
              <p className="text-sm text-red-600 mt-2">{locationError}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Latitude</label>
              <Input
                type="number"
                name="latitude"
                step="any"
                value={formData.latitude}
                onChange={handleChange}
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Longitude</label>
              <Input
                type="number"
                name="longitude"
                step="any"
                value={formData.longitude}
                onChange={handleChange}
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Description</label>
            <textarea
              name="description"
              placeholder="Additional details about the food..."
              value={formData.description}
              onChange={handleChange}
              rows={3}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex gap-3 pt-4">
            <Button type="button" onClick={onClose} variant="outline" className="flex-1 bg-transparent">
              Cancel
            </Button>
            <Button type="submit" disabled={loading || locationLoading} className="flex-1 bg-emerald-600 hover:bg-emerald-700">
              {loading ? "Posting..." : "Post Item"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
