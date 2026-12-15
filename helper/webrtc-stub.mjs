// The single-file helper skips WebRTC (it needs a native module). It reaches
// regular TCP/uTP peers, DHT and trackers, which is what the helper is for.
export const RTCPeerConnection = globalThis.RTCPeerConnection
export const RTCSessionDescription = globalThis.RTCSessionDescription
export const RTCIceCandidate = globalThis.RTCIceCandidate
export default {}
