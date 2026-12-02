import Foundation

let resolver = try PageImage(headers: ["x-nyora-mangaplus-key": "ab02", "X-Nyora-Image-Key": "ff", "Referer": "site"])
precondition(resolver.headers == ["Referer": "site"])
let decoded = try resolver.decode(Data([0x54, 0xda, 0x54, 0xe2]), contentType: "application/octet-stream")
precondition(decoded == Data([0xff, 0xd8, 0xff, 0xe0]))
let domains = ["a.example", ".b.example", "login.test", "other.test", "notb.example"]
let cookies = domains.map { domain in HTTPCookie(properties: [.name:"id", .value:domain, .domain:domain, .path:"/"])! }
let allowed = verificationCookies(cookies, hosts: ["reader.b.example", "login.test"])
precondition(Set(allowed.map(\.value)) == Set([".b.example", "login.test"]))
