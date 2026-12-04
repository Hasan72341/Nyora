# Platform source distribution implementation plan

**Goal:** require user-linked Android source definitions and retain iOS build-time JSON injection.
**Architecture:** a native repository snapshot/cache behind the existing Kotlin request bridge; one React Native activation panel on Android; the existing Kotlin/Native generated JSON resources on iOS.
**Constraints:** primary executes personally, no agents; Hasan72341 only; headless/silent; heavy checks on GitHub; all check/log commands through trim_log.sh.

- [x] Prove the prior APK lacks link activation: real Android 320 dp review 47320708098 fails on the missing source-repository-url field.
- [x] Prove the compiler previously accepted embedded Android sources: regression run 47320550653 fails the new archive assertion.
- [x] Implement SourceRepository.kt with bounded HTTPS downloads, canonical validation, atomic cache callbacks, offline restore, stale refresh, removal and concurrent-operation invalidation; add native unit cases.
- [x] Strip Android source JSON, keep a source-policy marker, validate linked AAR/APK distribution and preserve installation of historical pinned SDKs.
- [x] Expose the Android-only native route and typed bridge; add the activation/refresh/remove UI and foreground refresh, retaining inactive first run and offline downloads after removal.
- [x] Retain iOS generated JSON and read-only native routes; add the no-link-UI assertion to its actual reading flow.
- [x] Pass mobile tests, TypeScript and compiler tests: 50 + TypeScript + 42 passed 47322505664 before the protocol-warning refinement.
- [x] Verify the final warning schema and native repository tests in the fresh paired SDK from compiler 011c180836c03b8c63d388359debdef1d18678a9 (47324454446); final cloud app checks 47324459874.
- [x] Download the complete original SDK, install and lock it atomically; cancel redundant unsigned feature-app continuation only after SDK publication is verified.
- [x] Integrate the reviewed change, run the signed main native gates including actual Android link entry/removal/offline retention and iOS built-in reading, and verify all five published assets.
- [x] Reconcile the watcher, update current docs and durable pipeline memory with exact provenance and verification.

- [x] Diagnose both iOS double-tap failures, merge PR8 with a consistent 450 ms window, and pass the unchanged native flows in fresh main47345597324. Android320/393 review47348270486 also passed.

Final app `dd3b4216194ca38e59356268f03edbceea869d59`, build `96391465`, SDK `13fc096a55ff84c11ad42629303fad211d93d6fdb9c28be9ca04260294a78c3b`. Five-asset publication/original-public digests verified; watcher47352280256 returned `Mobile reconciliation: done`. See [verification](../../platform-source-distribution.md).
