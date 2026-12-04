import ExpoModulesCore
import Foundation
import NyoraEngine
import UIKit
import WebKit

private struct Failure: LocalizedError {
    let errorDescription: String?
    init(_ message: String) { errorDescription = message }
}
private let standardAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"
private func httpURL(_ text: String) throws -> URL {
    guard let url = URL(string: text), let scheme = url.scheme?.lowercased(),
          ["https", "http"].contains(scheme), url.host != nil else { throw Failure("Invalid source URL") }
    return url
}

private struct HTTPInput: Decodable {
    let method: String
    let url: String
    let headers: [String: String]
    let bodyB64: String?
}
private struct HTTPOutput: Encodable {
    let status: Int
    let headers: [String: String]
    let bodyB64: String
    let contentType: String?
    let finalUrl: String?
}
private final class SourceSession: NSObject, NyoraHttpTransport {
    static let shared = SourceSession()
    let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.httpCookieStorage = .shared
        config.httpShouldSetCookies = true
        config.timeoutIntervalForRequest = 30
        config.timeoutIntervalForResource = 90
        config.httpMaximumConnectionsPerHost = 4
        return URLSession(configuration: config)
    }()
    func saveVerification(for url: URL) {
        if let host = url.host?.lowercased() { UserDefaults.standard.set(true, forKey: "Nyora.verifiedHost." + host) }
    }
    func useVerificationAgent(_ request: inout URLRequest) {
        if let host = request.url?.host?.lowercased(),
           UserDefaults.standard.bool(forKey: "Nyora.verifiedHost." + host) {
            request.setValue(standardAgent, forHTTPHeaderField: "User-Agent")
        }
    }
    func perform(requestJson: String) -> String {
        do {
            let input = try JSONDecoder().decode(HTTPInput.self, from: Data(requestJson.utf8))
            var request = URLRequest(url: try httpURL(input.url))
            request.httpMethod = input.method
            request.allHTTPHeaderFields = input.headers
            if let body = input.bodyB64 { request.httpBody = Data(base64Encoded: body) }
            useVerificationAgent(&request)
            let (response, data) = try fetch(request)
            var headers = [String: String]()
            for (key, value) in response.allHeaderFields { headers[String(describing: key)] = String(describing: value) }
            let result = HTTPOutput(status: response.statusCode, headers: headers, bodyB64: data.base64EncodedString(),
                                    contentType: response.value(forHTTPHeaderField: "Content-Type"), finalUrl: response.url?.absoluteString)
            return String(decoding: try JSONEncoder().encode(result), as: UTF8.self)
        } catch {
            let failure = HTTPOutput(status: 0, headers: [:], bodyB64: Data(error.localizedDescription.utf8).base64EncodedString(),
                                     contentType: "text/plain; charset=utf-8", finalUrl: nil)
            return (try? String(decoding: JSONEncoder().encode(failure), as: UTF8.self)) ?? #"{"status":0,"headers":{},"bodyB64":""}"#
        }
    }
    private final class ResultBox: @unchecked Sendable {
        var result: Result<(HTTPURLResponse, Data), Error>?
    }
    func fetch(_ request: URLRequest) throws -> (HTTPURLResponse, Data) {
        let ready = DispatchSemaphore(value: 0)
        let box = ResultBox()
        session.dataTask(with: request) { data, response, error in
            if let error { box.result = .failure(error) }
            else if let http = response as? HTTPURLResponse { box.result = .success((http, data ?? Data())) }
            else { box.result = .failure(Failure("Missing HTTP response")) }
            ready.signal()
        }.resume()
        ready.wait()
        guard let result = box.result else { throw Failure("Missing session result") }
        return try result.get()
    }
}

private enum DeviceEngine {
    static let registered: Void = NyoraNativeEngine.shared.setHttpTransport(transport: SourceSession.shared)
    static let workers: OperationQueue = {
        let queue = OperationQueue()
        queue.name = "xyz.nyora.mobile.engine"
        queue.maxConcurrentOperationCount = 4
        return queue
    }()
    static let routes: Set<String> = ["sources/catalog", "sources/audit", "sources/popular", "sources/latest",
                                      "sources/search", "sources/filters", "sources/headers", "manga/details", "manga/pages"]
    static func work<T>(_ body: @escaping () throws -> T) async throws -> T {
        try await withCheckedThrowingContinuation { continuation in
            workers.addOperation { continuation.resume(with: Result { try body() }) }
        }
    }
    static func request(_ path: String, _ params: [String: String]) throws -> String {
        guard routes.contains(path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))) else {
            throw Failure("Unknown or read-only engine path: " + path)
        }
        _ = registered
        let json = String(decoding: try JSONEncoder().encode(params), as: UTF8.self)
        return NyoraNativeEngine.shared.request(path: path, paramsJson: json)
    }
    static func image(_ id: String, url: String, headers: [String: String]) throws -> String {
        struct HeaderResponse: Decodable { var headers: [String: String]?; var error: String? }
        let payload = try request("sources/headers", ["id": id])
        let result = try JSONDecoder().decode(HeaderResponse.self, from: Data(payload.utf8))
        guard let defaults = result.headers else { throw Failure(result.error ?? "Missing source headers") }
        var req = URLRequest(url: try httpURL(url))
        req.setValue(standardAgent, forHTTPHeaderField: "User-Agent")
        let image = try PageImage(headers: defaults.merging(headers, uniquingKeysWith: { _, page in page }))
        for (key, value) in image.headers {
            req.setValue(value, forHTTPHeaderField: key)
        }
        SourceSession.shared.useVerificationAgent(&req)
        let (response, data) = try SourceSession.shared.fetch(req)
        guard (200..<300).contains(response.statusCode) else {
            throw Failure("Image unavailable (HTTP \(response.statusCode))")
        }
        let file = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil,
                                               create: true).appendingPathComponent("nyora-" + UUID().uuidString + ".image")
        try image.decode(data, contentType: response.mimeType).write(to: file, options: .atomic)
        return file.absoluteString
    }
    private struct Source: Decodable { let id, domain: String }
    private struct Catalogue: Decodable { let entries: [Source] }
    static func sourceURL(_ id: String) throws -> URL {
        let response = try request("sources/catalog", [:])
        let catalogue = try JSONDecoder().decode(Catalogue.self, from: Data(response.utf8))
        guard let source = catalogue.entries.first(where: { $0.id == id }) else { throw Failure("Unknown source: " + id) }
        return try httpURL("https://" + source.domain + "/")
    }
}

@MainActor private final class VerificationWindow: UIViewController, WKNavigationDelegate {
    private var visitedHosts = Set<String>()
    private let web = WKWebView()
    private let url: URL
    private var completion: ((Result<Void, Error>) -> Void)?
    init(url: URL, completion: @escaping (Result<Void, Error>) -> Void) {
        self.url = url
        self.completion = completion
        super.init(nibName: nil, bundle: nil)
    }
    required init?(coder: NSCoder) { fatalError("Unsupported initializer") }
    override func loadView() { view = web }
    override func viewDidLoad() {
        super.viewDidLoad()
        title = "Source verification"
        web.customUserAgent = standardAgent
        web.navigationDelegate = self
        if let host = url.host?.lowercased() { visitedHosts.insert(host) }
        navigationItem.leftBarButtonItem = UIBarButtonItem(barButtonSystemItem: .cancel, target: self, action: #selector(cancel))
        navigationItem.rightBarButtonItem = UIBarButtonItem(barButtonSystemItem: .done, target: self, action: #selector(done))
        let store = web.configuration.websiteDataStore.httpCookieStore
        Task {
            for cookie in HTTPCookieStorage.shared.cookies(for: url) ?? [] { await store.setCookie(cookie) }
            web.load(URLRequest(url: url))
        }
    }
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        if let host = webView.url?.host?.lowercased() { visitedHosts.insert(host) }
    }
    private func finish(_ result: Result<Void, Error>) {
        guard let completion else { return }
        self.completion = nil
        dismiss(animated: true) { completion(result) }
    }
    @objc private func cancel() { finish(.failure(Failure("Verification cancelled"))) }
    @objc private func done() {
        web.configuration.websiteDataStore.httpCookieStore.getAllCookies { cookies in
            for cookie in verificationCookies(cookies, hosts: self.visitedHosts) { HTTPCookieStorage.shared.setCookie(cookie) }
            SourceSession.shared.saveVerification(for: self.url)
            if let final = self.web.url { SourceSession.shared.saveVerification(for: final) }
            self.finish(.success(()))
        }
    }
    static func present(url: URL, from presenter: UIViewController?) async throws {
        guard let presenter, presenter.viewIfLoaded?.window != nil, presenter.presentedViewController == nil else {
            throw Failure("No active verification window")
        }
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            let controller = VerificationWindow(url: url) { continuation.resume(with: $0) }
            let nav = UINavigationController(rootViewController: controller)
            nav.isModalInPresentation = true
            presenter.present(nav, animated: true)
        }
    }
}

public final class NyoraEngineModule: Module {
    public func definition() -> ModuleDefinition {
        Name("NyoraMobileEngine")
        AsyncFunction("request") { (path: String, params: [String: String]) async throws -> String in
            try await DeviceEngine.work { try DeviceEngine.request(path, params) }
        }
        AsyncFunction("metadata") { () throws -> String in
            let bundle = Bundle(for: NyoraEngineModule.self)
            guard let url = bundle.url(forResource: "NyoraMobileEngineMetadata", withExtension: "bundle"),
                  let file = Bundle(url: url)?.url(forResource: "manifest", withExtension: "json") else {
                throw Failure("Missing SDK release metadata")
            }
            return try String(contentsOf: file, encoding: .utf8)
        }
        AsyncFunction("downloadImage") { (id: String, url: String, headers: [String: String]) async throws -> String in
            try await DeviceEngine.work { try DeviceEngine.image(id, url: url, headers: headers) }
        }
        AsyncFunction("verifySource") { (id: String) async throws -> Void in
            let url = try await DeviceEngine.work { try DeviceEngine.sourceURL(id) }
            try await VerificationWindow.present(url: url, from: self.appContext?.utilities?.currentViewController())
        }
    }
}
