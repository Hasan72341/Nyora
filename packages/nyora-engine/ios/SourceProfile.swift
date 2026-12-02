import Foundation

struct PageImage {
    var headers: [String: String]
    private let key: [UInt8]
    init(headers: [String: String]) throws {
        let names = ["x-nyora-mangaplus-key", "x-nyora-image-key"]
        self.headers = headers.filter { !names.contains($0.key.lowercased()) }
        let raw = names.compactMap { name in headers.first(where: { $0.key.lowercased() == name && !$0.value.isEmpty })?.value }.first ?? ""
        var decoded = [UInt8]()
        let digits = Array(raw.utf8)
        guard digits.count.isMultiple(of: 2) else { throw URLError(.cannotDecodeContentData) }
        for offset in stride(from: 0, to: digits.count, by: 2) {
            guard let byte = UInt8(String(decoding: digits[offset...offset+1], as: UTF8.self), radix: 16) else {
                throw URLError(.cannotDecodeContentData)
            }
            decoded.append(byte)
        }
        key = decoded
    }
    func decode(_ bytes: Data, contentType: String?) throws -> Data {
        let type = contentType?.lowercased().components(separatedBy: ";").first
        guard type?.hasPrefix("image/") == true || (!key.isEmpty && (type == nil || type == "application/octet-stream")) else {
            throw URLError(.cannotDecodeContentData)
        }
        guard !key.isEmpty else { return bytes }
        var result = bytes
        result.withUnsafeMutableBytes { (buffer: UnsafeMutableRawBufferPointer) in
            for index in 0..<buffer.count { buffer[index] ^= key[index % key.count] }
        }
        return result
    }
}

func verificationCookies(_ cookies: [HTTPCookie], hosts: Set<String>) -> [HTTPCookie] {
    cookies.filter { cookie in
        let domain = cookie.domain.trimmingCharacters(in: CharacterSet(charactersIn: ".")).lowercased()
        return hosts.contains(where: { $0 == domain || $0.hasSuffix("." + domain) })
    }
}
