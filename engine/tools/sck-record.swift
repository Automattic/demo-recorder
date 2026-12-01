// sck-record: records a region of the main display with ScreenCaptureKit.
//
// Unlike ffmpeg's AVFoundation screen input (a timer that isn't locked to the display), this
// delivers one frame per actual screen update, with the time it was shown. That removes the
// "beat" that made the cursor alternate between moving and holding on every other frame.
//
// Usage: sck-record --x <pt> --y <pt> --w <pt> --h <pt> --out file.mov [--scale 2]
//    or: sck-record --app <name> [--title <text>] --x <pt> --y <pt> --w <pt> --h <pt> --out file.mov
//        Window mode: records only that app's window (largest match), so other windows covering
//        it aren't captured. --x/--y are then the crop offset inside the window (e.g. below
//        Chromium's tab strip) and --w/--h the size of the area to keep.
//    or: sck-record --list   (prints on-screen windows: app, title, frame)
// Prints "started", then "frame <seconds since first frame> <wall clock>" per new frame.
// Send "q" on stdin to stop; it finishes the file and exits.
//
// Build (done by /demo-setup): swiftc -O -swift-version 5 tools/sck-record.swift -o bin/sck-record
//    or: sck-record --display   (prints the main display: width height scale refresh)

import AVFoundation
import CoreMedia
import Foundation
import ScreenCaptureKit

// Initialise CoreGraphics' connection to the window server up front: window capture asserts
// (CGS_REQUIRE_INIT) without it, and nothing else in window mode happens to do it.
_ = CGMainDisplayID()

var opts = [String: String]()
var argIter = CommandLine.arguments.dropFirst().makeIterator()
while let k = argIter.next() {
	if k.hasPrefix("--"), let v = argIter.next() { opts[String(k.dropFirst(2))] = v }
}
func num(_ k: String, _ d: Double? = nil) -> Double {
	if let v = opts[k], let n = Double(v) { return n }
	if let d = d { return d }
	FileHandle.standardError.write("missing --\(k)\n".data(using: .utf8)!)
	exit(2)
}
if CommandLine.arguments.contains("--display") {
	// The main display's size in points and its backing scale, for /demo-setup.
	let id = CGMainDisplayID()
	let b = CGDisplayBounds(id)
	let mode = CGDisplayCopyDisplayMode(id)
	let scale = mode.map { Double($0.pixelWidth) / Double($0.width) } ?? 0
	print("display \(Int(b.width)) \(Int(b.height)) \(scale) \(mode?.refreshRate ?? 0)")
	exit(0)
}
if CommandLine.arguments.contains("--list") {
	let c = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: false)
	for w in c.windows where w.frame.width > 200 {
		print("\(w.owningApplication?.applicationName ?? "?") | \(w.title ?? "") | \(Int(w.frame.origin.x)),\(Int(w.frame.origin.y)) \(Int(w.frame.width))x\(Int(w.frame.height)) | onScreen \(w.isOnScreen)")
	}
	exit(0)
}
let rect = CGRect(x: num("x"), y: num("y"), width: num("w"), height: num("h"))
let scale = num("scale", 2)
let outURL = URL(fileURLWithPath: opts["out"] ?? "capture.mov")
let pw = Int(rect.width * scale)
let ph = Int(rect.height * scale)
try? FileManager.default.removeItem(at: outURL)

final class Recorder: NSObject, SCStreamOutput, SCStreamDelegate {
	let writer: AVAssetWriter
	let input: AVAssetWriterInput
	let lock = NSLock()
	var firstPTS: CMTime?
	var stopped = false
	var dropped = 0

	init(url: URL, width: Int, height: Int) throws {
		writer = try AVAssetWriter(outputURL: url, fileType: .mov)
		// ProRes 422 (standard) as a temporary capture file; the recorder makes the deliverables.
		input = AVAssetWriterInput(mediaType: .video, outputSettings: [
			AVVideoCodecKey: AVVideoCodecType.proRes422,
			AVVideoWidthKey: width,
			AVVideoHeightKey: height,
			AVVideoColorPropertiesKey: [
				AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
				AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
				AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
			],
		])
		input.expectsMediaDataInRealTime = true
		writer.add(input)
	}

	func stream(_ stream: SCStream, didOutputSampleBuffer sb: CMSampleBuffer, of type: SCStreamOutputType) {
		guard type == .screen, sb.isValid else { return }
		// Only frames with new content; "idle" frames repeat the previous one.
		guard let atts = CMSampleBufferGetSampleAttachmentsArray(sb, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]],
		      let raw = atts.first?[.status] as? Int,
		      let status = SCFrameStatus(rawValue: raw), status == .complete else { return }
		let pts = CMSampleBufferGetPresentationTimeStamp(sb)
		let now = Date().timeIntervalSince1970
		lock.lock()
		defer { lock.unlock() }
		if stopped { return }
		if firstPTS == nil {
			writer.startWriting()
			writer.startSession(atSourceTime: pts)
			firstPTS = pts
		}
		if input.isReadyForMoreMediaData {
			input.append(sb)
		} else {
			dropped += 1
		}
		let t = CMTimeGetSeconds(CMTimeSubtract(pts, firstPTS!))
		print(String(format: "frame %.6f %.6f", t, now))
		fflush(stdout)
	}

	func stream(_ stream: SCStream, didStopWithError error: Error) {
		FileHandle.standardError.write("stream stopped: \(error)\n".data(using: .utf8)!)
	}

	func finish() async {
		lock.lock()
		stopped = true
		lock.unlock()
		if firstPTS != nil {
			input.markAsFinished()
			await writer.finishWriting()
		}
		FileHandle.standardError.write("finished, dropped \(dropped)\n".data(using: .utf8)!)
	}
}

let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: false)
let filter: SCContentFilter
if let app = opts["app"] {
	let title = opts["title"]
	let matches = content.windows.filter { w in
		(w.owningApplication?.applicationName ?? "").localizedCaseInsensitiveContains(app) &&
			(title == nil || (w.title ?? "").localizedCaseInsensitiveContains(title!)) &&
			w.frame.width > 200
	}
	guard let win = matches.max(by: { $0.frame.width * $0.frame.height < $1.frame.width * $1.frame.height }) else {
		FileHandle.standardError.write("no window for app \(app) title \(title ?? "*")\n".data(using: .utf8)!)
		exit(1)
	}
	FileHandle.standardError.write("window: \(win.owningApplication?.applicationName ?? "") | \(win.title ?? "") | \(win.frame)\n".data(using: .utf8)!)
	filter = SCContentFilter(desktopIndependentWindow: win)
} else {
	guard let display = content.displays.first(where: { $0.displayID == CGMainDisplayID() }) else {
		FileHandle.standardError.write("no main display\n".data(using: .utf8)!)
		exit(1)
	}
	filter = SCContentFilter(display: display, excludingWindows: [])
}
let config = SCStreamConfiguration()
config.sourceRect = rect
config.width = pw
config.height = ph
config.minimumFrameInterval = CMTime(value: 1, timescale: 60)
config.showsCursor = false
config.queueDepth = 8
config.pixelFormat = kCVPixelFormatType_32BGRA
config.colorSpaceName = CGColorSpace.sRGB
config.scalesToFit = false

let recorder = try Recorder(url: outURL, width: pw, height: ph)
let stream = SCStream(filter: filter, configuration: config, delegate: recorder)
try stream.addStreamOutput(recorder, type: .screen, sampleHandlerQueue: DispatchQueue(label: "sck-record.frames"))
try await stream.startCapture()
print("started")
fflush(stdout)

// Wait for "q" on stdin (or end of input), then stop cleanly.
await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
	DispatchQueue.global().async {
		while let line = readLine() {
			if line.hasPrefix("q") { break }
		}
		c.resume()
	}
}
try? await stream.stopCapture()
await recorder.finish()
exit(0)
