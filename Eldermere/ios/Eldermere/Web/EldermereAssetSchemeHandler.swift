import Foundation
import WebKit

/// Serves offline bundled web assets from `Bundle.main/www/` via `eldermere://app/...`
/// with CORS & accurate MIME headers while strictly guarding against `WKURLSchemeTask`
/// cancellation races.
final class EldermereAssetSchemeHandler: NSObject, WKURLSchemeHandler {
    private let wwwRootURL: URL?
    private let ioQueue = DispatchQueue(label: "com.taylorlehman.chronicles.eldermere.assets", qos: .userInitiated)
    private var activeTasks = Set<ObjectIdentifier>()

    init(wwwRootURL: URL? = Bundle.main.url(forResource: "www", withExtension: nil)) {
        self.wwwRootURL = wwwRootURL
        super.init()
    }

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        let taskId = ObjectIdentifier(urlSchemeTask)
        activeTasks.insert(taskId)

        guard let requestURL = urlSchemeTask.request.url,
              let rootURL = wwwRootURL,
              let resolved = AssetPathResolver.resolve(requestURL: requestURL, wwwRootURL: rootURL) else {
            finishNotFound(urlSchemeTask, taskId: taskId, url: urlSchemeTask.request.url)
            return
        }

        let rangeHeader = urlSchemeTask.request.value(forHTTPHeaderField: "Range")

        ioQueue.async { [weak self] in
            let data = try? Data(contentsOf: resolved.fileURL, options: .mappedIfSafe)
            DispatchQueue.main.async {
                guard let self, self.activeTasks.remove(taskId) != nil else {
                    return
                }
                guard let data else {
                    self.sendResponse(
                        task: urlSchemeTask,
                        url: requestURL,
                        statusCode: 404,
                        mimeType: "text/plain; charset=utf-8",
                        data: Data()
                    )
                    return
                }

                switch HttpByteRange.parse(rangeHeader, totalLength: data.count) {
                case .none:
                    self.sendResponse(
                        task: urlSchemeTask,
                        url: requestURL,
                        statusCode: 200,
                        mimeType: resolved.mimeType,
                        data: data,
                        extraHeaders: ["Accept-Ranges": "bytes"]
                    )
                case let .range(byteRange):
                    let slice = data.subdata(in: byteRange.lowerBound..<(byteRange.upperBound + 1))
                    self.sendResponse(
                        task: urlSchemeTask,
                        url: requestURL,
                        statusCode: 206,
                        mimeType: resolved.mimeType,
                        data: slice,
                        extraHeaders: [
                            "Accept-Ranges": "bytes",
                            "Content-Range": "bytes \(byteRange.lowerBound)-\(byteRange.upperBound)/\(data.count)",
                        ]
                    )
                case .unsatisfiable:
                    self.sendResponse(
                        task: urlSchemeTask,
                        url: requestURL,
                        statusCode: 416,
                        mimeType: "text/plain; charset=utf-8",
                        data: Data(),
                        extraHeaders: [
                            "Accept-Ranges": "bytes",
                            "Content-Range": "bytes */\(data.count)",
                        ]
                    )
                }
            }
        }
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {
        activeTasks.remove(ObjectIdentifier(urlSchemeTask))
    }

    private func finishNotFound(_ task: WKURLSchemeTask, taskId: ObjectIdentifier, url: URL?) {
        guard activeTasks.remove(taskId) != nil else { return }
        guard let fallbackURL = url ?? URL(string: WebOriginPolicy.entryURLString) else { return }
        sendResponse(
            task: task,
            url: fallbackURL,
            statusCode: 404,
            mimeType: "text/plain; charset=utf-8",
            data: Data()
        )
    }

    private func sendResponse(
        task: WKURLSchemeTask,
        url: URL,
        statusCode: Int,
        mimeType: String,
        data: Data,
        extraHeaders: [String: String] = [:]
    ) {
        var headers: [String: String] = [
            "Content-Type": mimeType,
            "Content-Length": String(data.count),
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "no-cache",
        ]
        for (key, value) in extraHeaders {
            headers[key] = value
        }
        if let response = HTTPURLResponse(
            url: url,
            statusCode: statusCode,
            httpVersion: "HTTP/1.1",
            headerFields: headers
        ) {
            task.didReceive(response)
        } else {
            let fallback = URLResponse(
                url: url,
                mimeType: mimeType,
                expectedContentLength: data.count,
                textEncodingName: mimeType.contains("utf-8") ? "utf-8" : nil
            )
            task.didReceive(fallback)
        }
        if !data.isEmpty {
            task.didReceive(data)
        }
        task.didFinish()
    }
}
