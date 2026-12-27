import WebKit

/// One app-local origin for the original export, including fetch("./figure.glb").
/// No file URLs, loopback listener, runtime downloads or arbitrary bundle access.
final class LocalAssets: NSObject, WKURLSchemeHandler {
    static let scheme = "anatomy"
    static let home = URL(string: "anatomy://atlas/index.html")!
    #if DEBUG && targetEnvironment(simulator)
    private var failOnce = ProcessInfo.processInfo.arguments.contains("-AtlasFailOnce")
    #endif

    private let types = [
        "html": "text/html", "css": "text/css", "js": "text/javascript",
        "svg": "image/svg+xml", "png": "image/png", "woff2": "font/woff2",
        "glb": "model/gltf-binary", "txt": "text/plain"
    ]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        do {
            guard let url = task.request.url, url.host == Self.home.host,
                  url.scheme == Self.scheme, task.request.httpMethod == "GET",
                  let type = types[url.pathExtension],
                  let root = Bundle.main.resourceURL else { throw URLError(.badURL) }

            let path = url.path(percentEncoded: true)
            #if DEBUG && targetEnvironment(simulator)
            if path == "/figure.glb", failOnce {
                failOnce = false
                throw URLError(.fileDoesNotExist)
            }
            #endif
            let file: URL
            switch path {
            case "/mobile.css", "/mobile.js":
                file = root.appendingPathComponent("Mobile" + path)
            case "/index.html", "/app.js", "/style.css", "/icon.svg", "/figure.glb",
                 "/latin.woff2", "/ru.woff2", "/licenses.txt":
                file = root.appendingPathComponent("dist" + path)
            default:
                guard path.wholeMatch(of: #/\/thumbs\/[a-z0-9_]+\.png/#) != nil else {
                    throw URLError(.fileDoesNotExist)
                }
                file = root.appendingPathComponent("dist" + path)
            }

            var data = try Data(contentsOf: file, options: .mappedIfSafe)
            if path == "/index.html" {
                // Mount the mobile UI at runtime. Keep every byte of dist intact in the app.
                let extra = """
                <link rel="stylesheet" href="./mobile.css">
                <script defer src="./mobile.js"></script>
                """
                let page = String(decoding: data, as: UTF8.self)
                data = Data(page.replacingOccurrences(of: "</head>", with: extra + "</head>").utf8)
            }
            let headers = [
                "Content-Type": type + (type.hasPrefix("text/") ? "; charset=utf-8" : ""),
                "Content-Length": String(data.count),
                "Access-Control-Allow-Origin": "*",
                "Content-Security-Policy": "default-src 'none'; script-src anatomy: 'wasm-unsafe-eval'; style-src anatomy: 'unsafe-inline'; img-src anatomy: blob: data:; connect-src anatomy: blob:; font-src anatomy:; worker-src blob:; base-uri 'none'"
            ]
            guard let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil,
                                                 headerFields: headers) else { throw URLError(.badServerResponse) }
            task.didReceive(response)
            task.didReceive(data)
            task.didFinish()
        } catch {
            task.didFailWithError(error)
        }
    }

    // Each small bundle read completes synchronously on this callback's queue.
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}
