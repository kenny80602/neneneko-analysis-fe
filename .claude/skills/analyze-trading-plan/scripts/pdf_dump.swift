import Foundation
import PDFKit
import AppKit

let args = CommandLine.arguments
guard args.count >= 3, let doc = PDFDocument(url: URL(fileURLWithPath: args[1])) else { print("cannot open"); exit(1) }
let out = args[2]
print("pages:", doc.pageCount)
for i in 0..<doc.pageCount {
    guard let page = doc.page(at: i) else { continue }
    let text = page.string ?? ""
    try? text.write(toFile: "\(out)/page\(i+1).txt", atomically: true, encoding: .utf8)
    let bounds = page.bounds(for: .mediaBox)
    let scale: CGFloat = 1.6
    let size = NSSize(width: bounds.width * scale, height: bounds.height * scale)
    let img = NSImage(size: size)
    img.lockFocus()
    NSColor.white.set(); NSRect(origin: .zero, size: size).fill()
    if let ctx = NSGraphicsContext.current?.cgContext {
        ctx.scaleBy(x: scale, y: scale)
        page.draw(with: .mediaBox, to: ctx)
    }
    img.unlockFocus()
    if let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
       let png = rep.representation(using: .png, properties: [:]) {
        try? png.write(to: URL(fileURLWithPath: "\(out)/page\(i+1).png"))
    }
    print("page", i+1, "chars", text.count, "size", Int(bounds.width), "x", Int(bounds.height))
}
