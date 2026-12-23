# Isolated map mode preview v2 (#4518 / #5368)

The existing foot sender, v1 receiver bytes and v1 ingress remain unchanged. V2 adds a separate explicit car/bike sender only for a current successful two-endpoint ORS result with matching computed mode and positive provider distance/duration. Unverified or unsupported provider results (including a driving fallback for a bicycle) do not have a v2 copy action. Geometry cache carries that provenance; changing transport/profile/points or rebuilding invalidates the previous share.

Like v1, the link contains only endpoints, distance/duration and a bounded projected sketch. No addresses, owner, profile, exact intermediate coordinates, analytical event, query string or remote API calls. The user explicitly copies; HEAD checks the bare v2 receiver before offering and again before copy. The isolated receiver scrubs the fragment from history and reveals the endpoints only on its explicit show action.

## Release boundary

The receiver's inline script hash is `sha256-DiyrIwIROu0vlyQTZvNbwH/bCLDTNbduLpP2PZuyh8o=`, style is `sha256-Retjy2lC7rM5ofLHG31+61DTO94xcN5n5WPOun/KzDo=`. Asset SHA-256 `8ab99328f182e016bae35c34baeaf591e4af328b458788af2240994db2ed240d`. The edge contract is owned by #5368; no active sender before exact header/CSP verification, no v1 changes, safe failure if either release is missing. Both local synthetic isolated browser and real edge nginx checks are required before rollout.
