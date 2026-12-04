@testable import Eldermere
import XCTest

final class AssetPathResolverTests: XCTestCase {
    private let wwwRoot = URL(fileURLWithPath: "/tmp/EldermereApp/www", isDirectory: true)

    func testRootAndEmptyPathsResolveToIndexHtml() {
        let rootURL = URL(string: "eldermere://app/")!
        let bareURL = URL(string: "eldermere://app")!

        let resolvedRoot = AssetPathResolver.resolve(requestURL: rootURL, wwwRootURL: wwwRoot)
        let resolvedBare = AssetPathResolver.resolve(requestURL: bareURL, wwwRootURL: wwwRoot)

        XCTAssertEqual(resolvedRoot?.fileURL.path, "/tmp/EldermereApp/www/index.html")
        XCTAssertEqual(resolvedRoot?.mimeType, "text/html; charset=utf-8")
        XCTAssertEqual(resolvedBare?.fileURL.path, "/tmp/EldermereApp/www/index.html")
        XCTAssertEqual(resolvedBare?.mimeType, "text/html; charset=utf-8")
    }

    func testNestedAssetsResolveWithCorrectMimeTypes() {
        let webpURL = URL(string: "eldermere://app/assets/crown/crown-full.webp")!
        let spriteURL = URL(string: "eldermere://app/sprites/humans_rider.webp")!
        let jsURL = URL(string: "eldermere://app/assets/index-abc.js?v=1#hash")!

        let resolvedWebp = AssetPathResolver.resolve(requestURL: webpURL, wwwRootURL: wwwRoot)
        let resolvedSprite = AssetPathResolver.resolve(requestURL: spriteURL, wwwRootURL: wwwRoot)
        let resolvedJs = AssetPathResolver.resolve(requestURL: jsURL, wwwRootURL: wwwRoot)

        XCTAssertEqual(resolvedWebp?.fileURL.path, "/tmp/EldermereApp/www/assets/crown/crown-full.webp")
        XCTAssertEqual(resolvedWebp?.mimeType, "image/webp")

        XCTAssertEqual(resolvedSprite?.fileURL.path, "/tmp/EldermereApp/www/sprites/humans_rider.webp")
        XCTAssertEqual(resolvedSprite?.mimeType, "image/webp")

        XCTAssertEqual(resolvedJs?.fileURL.path, "/tmp/EldermereApp/www/assets/index-abc.js")
        XCTAssertEqual(resolvedJs?.mimeType, "application/javascript; charset=utf-8")
    }

    func testPathTraversalAndDisallowedOriginsAreRejected() {
        XCTAssertNil(AssetPathResolver.resolve(requestURL: URL(string: "eldermere://app/../Info.plist")!, wwwRootURL: wwwRoot))
        XCTAssertNil(AssetPathResolver.resolve(requestURL: URL(string: "eldermere://app/assets/../../secret")!, wwwRootURL: wwwRoot))
        XCTAssertNil(AssetPathResolver.resolve(requestURL: URL(string: "eldermere://app/%2e%2e/Info.plist")!, wwwRootURL: wwwRoot))
        XCTAssertNil(AssetPathResolver.resolve(requestURL: URL(string: "https://example.com/index.html")!, wwwRootURL: wwwRoot))
    }

    func testMimeTypesForWebAssets() {
        XCTAssertEqual(AssetPathResolver.mimeType(forPathExtension: "html"), "text/html; charset=utf-8")
        XCTAssertEqual(AssetPathResolver.mimeType(forPathExtension: "js"), "application/javascript; charset=utf-8")
        XCTAssertEqual(AssetPathResolver.mimeType(forPathExtension: "css"), "text/css; charset=utf-8")
        XCTAssertEqual(AssetPathResolver.mimeType(forPathExtension: "webp"), "image/webp")
        XCTAssertEqual(AssetPathResolver.mimeType(forPathExtension: "svg"), "image/svg+xml")
        XCTAssertEqual(AssetPathResolver.mimeType(forPathExtension: "woff2"), "font/woff2")
        XCTAssertEqual(AssetPathResolver.mimeType(forPathExtension: "png"), "image/png")
        XCTAssertEqual(AssetPathResolver.mimeType(forPathExtension: "jpg"), "image/jpeg")
        XCTAssertEqual(AssetPathResolver.mimeType(forPathExtension: "m4a"), "audio/mp4")
        XCTAssertEqual(AssetPathResolver.mimeType(forPathExtension: "mp3"), "audio/mpeg")
        XCTAssertEqual(AssetPathResolver.mimeType(forPathExtension: "wav"), "audio/wav")
        XCTAssertEqual(AssetPathResolver.mimeType(forPathExtension: "aac"), "audio/aac")
        XCTAssertEqual(AssetPathResolver.mimeType(forPathExtension: "ogg"), "audio/ogg")
        XCTAssertEqual(AssetPathResolver.mimeType(forPathExtension: "bin"), "application/octet-stream")
    }

    func testHttpByteRangeParsing() {
        XCTAssertEqual(HttpByteRange.parse(nil, totalLength: 100), .none)
        XCTAssertEqual(HttpByteRange.parse("   ", totalLength: 100), .none)
        XCTAssertEqual(HttpByteRange.parse("bytes=0-1", totalLength: 100), .range(0...1))
        XCTAssertEqual(HttpByteRange.parse("bytes=10-", totalLength: 100), .range(10...99))
        XCTAssertEqual(HttpByteRange.parse("bytes=-5", totalLength: 100), .range(95...99))
        XCTAssertEqual(HttpByteRange.parse("bytes=90-500", totalLength: 100), .range(90...99))
        XCTAssertEqual(HttpByteRange.parse("bytes=100-120", totalLength: 100), .unsatisfiable)
        XCTAssertEqual(HttpByteRange.parse("bytes=15-10", totalLength: 100), .unsatisfiable)
        XCTAssertEqual(HttpByteRange.parse("bytes=0-0", totalLength: 0), .unsatisfiable)
        XCTAssertEqual(HttpByteRange.parse("items=0-5", totalLength: 100), .unsatisfiable)
    }
}
