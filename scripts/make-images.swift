// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Makes the app's images with Apple's own graphics, from assets/logo.png (wide) and assets/icon.png (square):
// swift scripts/make-images.swift [logoSource] [iconSource]
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

func load(_ argument: Int, _ fallback: String) -> CGImage {
    let source = CommandLine.arguments.count > argument ? CommandLine.arguments[argument] : fallback
    guard let input = CGImageSourceCreateWithURL(URL(fileURLWithPath: source) as CFURL, nil),
          let image = CGImageSourceCreateImageAtIndex(input, 0, nil) else { fatalError("cannot read \(source)") }
    return image
}
let logo = load(1, "assets/logo.png")
let icon = load(2, "assets/icon.png")

// Draws part of an image (measured from its top left) on black at a new size. `inset` leaves a margin, as a share
// of the width. Redrawing also drops any embedded metadata.
func save(_ path: String, _ image: CGImage, crop: CGRect? = nil, width: Int, height: Int, inset: CGFloat = 0) {
    let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
    context.interpolationQuality = .high
    context.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
    context.fill(CGRect(x: 0, y: 0, width: width, height: height))
    let part = crop.map { image.cropping(to: $0)! } ?? image
    let margin = inset * CGFloat(width)
    context.draw(part, in: CGRect(x: margin, y: margin, width: CGFloat(width) - 2 * margin, height: CGFloat(height) - 2 * margin))
    let out = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(out, context.makeImage()!, nil)
    CGImageDestinationFinalize(out)
}

save("assets/logo.png", logo, width: logo.width, height: logo.height)
save("assets/icon.png", icon, width: icon.width, height: icon.height)
save("web/logo.png", logo, crop: CGRect(x: 40, y: 185, width: 1440, height: 610), width: 720, height: 305)
// a small margin keeps the icon's own border clear of the phone's rounded corners
for size in [180, 192, 512] {
    save("web/icon-\(size).png", icon, width: size, height: size, inset: 0.035)
}
