#if DEBUG
import AVFAudio
import Foundation
import UIKit
import WebKit
import WebRTC

// 140-1: the gate probe of the native call engine. Debug builds only.
//
// The probe answers one question: does the page stay alive in the background
// when Swift holds the microphone?
// In the default mode "none", the page holds no media.
// The probe sends the microphone through a loopback pair of peer connections
// in the app process. It does not set the audio session category.
// The report shows the category and the mode that exist when you ask.
// The page side is `CallProbe.pageScript`. The checklist is in
// `docs/phases/PHASE-140-NATIVECALL.md`.

/// The `chalkCallProbe` message handler.
///
/// It answers only the main frame of the server origin. For any other frame it returns the error "refused".
/// It knows three requests:
///
/// - `{op: "start"}` starts the loopback call and the pings, and returns true.
///   If the user refuses the microphone, it returns the error "no microphone".
///   If WebRTC cannot make a peer connection, it returns the error "no peer connection".
/// - `{op: "stop"}` stops both and returns true.
/// - `{op: "report"}` returns the record of the pings and the state of the audio session.
final class CallProbe: NSObject, WKScriptMessageHandlerWithReply {
    static let name = "chalkCallProbe"

    /// The time between two pings to the page, in seconds.
    static let pingSeconds = 10

    let serverOrigin: String?
    private weak var webView: WKWebView?
    private var factory: RTCPeerConnectionFactory?
    private var sender: RTCPeerConnection?
    private var receiver: RTCPeerConnection?
    private var senderDelegate: ProbeLoopDelegate?
    private var receiverDelegate: ProbeLoopDelegate?
    private var track: RTCAudioTrack?
    private var pingTask: Task<Void, Never>?
    private var startedAt = Date()
    private var pings: [[String: Any]] = []
    private var interruptions = 0
    private var interruptionObserver: NSObjectProtocol?

    init(serverOrigin: String?) {
        self.serverOrigin = serverOrigin
    }

    @MainActor
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage
    ) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame,
              originString(message.frameInfo.securityOrigin) == serverOrigin
        else { return (nil, "refused") }
        guard let body = message.body as? [String: Any] else { return (nil, "unknown request") }
        switch body["op"] as? String {
        case "start":
            webView = message.webView
            if let error = await start() { return (nil, error) }
            return (true, nil)
        case "stop":
            stop()
            return (true, nil)
        case "report":
            return (await report(), nil)
        default:
            return (nil, "unknown request")
        }
    }

    // MARK: loopback call

    @MainActor
    private func start() async -> String? {
        stop()
        guard await AVAudioApplication.requestRecordPermission() else { return "no microphone" }

        let factory = RTCPeerConnectionFactory()
        let config = RTCConfiguration()
        config.sdpSemantics = .unifiedPlan
        let none = RTCMediaConstraints(mandatoryConstraints: nil, optionalConstraints: nil)
        let senderDelegate = ProbeLoopDelegate()
        let receiverDelegate = ProbeLoopDelegate()
        guard let sender = factory.peerConnection(with: config, constraints: none, delegate: senderDelegate),
              let receiver = factory.peerConnection(with: config, constraints: none, delegate: receiverDelegate)
        else { return "no peer connection" }
        senderDelegate.other = receiver
        receiverDelegate.other = sender

        let track = factory.audioTrack(with: factory.audioSource(with: none), trackId: "probe-mic")
        sender.add(track, streamIds: ["probe"])

        self.factory = factory
        self.sender = sender
        self.receiver = receiver
        self.senderDelegate = senderDelegate
        self.receiverDelegate = receiverDelegate
        self.track = track
        startedAt = Date()
        pings = []
        interruptions = 0
        interruptionObserver = NotificationCenter.default.addObserver(
            forName: AVAudioSession.interruptionNotification, object: nil, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.interruptions += 1 }
        }

        sender.offer(for: none) { offer, _ in
            guard let offer else { return }
            sender.setLocalDescription(offer) { _ in
                receiver.setRemoteDescription(offer) { _ in
                    receiver.answer(for: none) { answer, _ in
                        guard let answer else { return }
                        receiver.setLocalDescription(answer) { _ in
                            sender.setRemoteDescription(answer) { _ in }
                        }
                    }
                }
            }
        }

        pingTask = Task { @MainActor [weak self] in
            var n = 0
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(Self.pingSeconds))
                guard !Task.isCancelled, let self else { return }
                n += 1
                await self.ping(n)
            }
        }
        return true
    }

    @MainActor
    private func stop() {
        pingTask?.cancel()
        pingTask = nil
        if let interruptionObserver {
            NotificationCenter.default.removeObserver(interruptionObserver)
        }
        interruptionObserver = nil
        sender?.close()
        receiver?.close()
        sender = nil
        receiver = nil
        senderDelegate = nil
        receiverDelegate = nil
        track = nil
        factory = nil
    }

    // MARK: pings

    /// Sends ping n to the page and records the time of the reply and the packets sent.
    /// A reply time of -1 means no valid reply: the web view was gone, the call failed, or the page did not return n.
    @MainActor
    private func ping(_ n: Int) async {
        let sentAt = Date()
        let sent = await packetsSent()
        let replied: Bool = await withCheckedContinuation { done in
            guard let webView else { return done.resume(returning: false) }
            webView.callAsyncJavaScript(
                "return window.chalkProbe.pong(n);", arguments: ["n": n], in: nil, in: .page
            ) { result in
                if case .success(let value) = result, (value as? Int) == n {
                    done.resume(returning: true)
                } else {
                    done.resume(returning: false)
                }
            }
        }
        pings.append([
            "n": n,
            "atMs": Int(sentAt.timeIntervalSince(startedAt) * 1000),
            "replyMs": replied ? Int(Date().timeIntervalSince(sentAt) * 1000) : -1,
            "packetsSent": sent,
            "appState": UIApplication.shared.applicationState.rawValue,
        ])
    }

    /// Returns the audio packets that the loopback call sent, or -1 if the count is unknown.
    @MainActor
    private func packetsSent() async -> Int {
        guard let sender else { return -1 }
        return await withCheckedContinuation { done in
            sender.statistics { report in
                var sent = -1
                for stat in report.statistics.values where stat.type == "outbound-rtp" {
                    if let n = stat.values["packetsSent"] as? NSNumber { sent = max(sent, n.intValue) }
                }
                done.resume(returning: sent)
            }
        }
    }

    @MainActor
    private func report() async -> [String: Any] {
        let session = AVAudioSession.sharedInstance()
        return [
            "running": sender != nil,
            "pings": pings,
            "packetsSent": await packetsSent(),
            "iceState": sender?.iceConnectionState.rawValue ?? -1,
            "interruptions": interruptions,
            "category": session.category.rawValue,
            "mode": session.mode.rawValue,
        ]
    }

    // MARK: page script

    /// The script that defines `window.chalkProbe`. It runs at document start.
    ///
    /// It wraps `WebSocket` to record when each socket of the page opens and closes, and when its last message arrives.
    /// `chalkProbe.start(mode)` starts the probe. The modes are "none", "silent", and "mic".
    /// In "silent", the page plays a silent audio element. In "mic", the page holds a microphone track.
    /// `chalkProbe.report()` returns the record of the page and of the app.
    static let pageScript = """
    (function () {
      if (window.chalkProbe) return;
      var handler = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.chalkCallProbe;
      if (!handler) return;

      var loaded = Date.now();
      var sockets = [];
      var Orig = window.WebSocket;
      function Probed(url, protocols) {
        var ws = protocols === undefined ? new Orig(url) : new Orig(url, protocols);
        var rec = { openedMs: null, closedMs: null, code: null, messages: 0, lastMessageMs: null };
        sockets.push(rec);
        ws.addEventListener("open", function () { rec.openedMs = Date.now() - loaded; });
        ws.addEventListener("message", function () { rec.messages += 1; rec.lastMessageMs = Date.now() - loaded; });
        ws.addEventListener("close", function (e) { rec.closedMs = Date.now() - loaded; rec.code = e.code; });
        return ws;
      }
      Probed.prototype = Orig.prototype;
      Probed.CONNECTING = Orig.CONNECTING;
      Probed.OPEN = Orig.OPEN;
      Probed.CLOSING = Orig.CLOSING;
      Probed.CLOSED = Orig.CLOSED;
      window.WebSocket = Probed;

      var run = null;

      function beep(ctx) {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        gain.gain.value = 0.2;
        osc.frequency.value = 440;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.3);
      }

      async function start(mode) {
        mode = mode || "none";
        if (run) await stop();
        var r = {
          mode: mode, startedMs: Date.now() - loaded, ticks: 0, maxGapMs: 0, lateTicks: 0,
          pongs: 0, beeps: [], visibility: [], held: null, timers: []
        };
        var ctx = new AudioContext();
        r.ctx = ctx;
        if (mode === "silent") {
          var osc = ctx.createOscillator();
          var mute = ctx.createGain();
          mute.gain.value = 0;
          var out = ctx.createMediaStreamDestination();
          osc.connect(mute);
          mute.connect(out);
          osc.start();
          var el = new Audio();
          el.srcObject = out.stream;
          await el.play();
          r.held = el;
        } else if (mode === "mic") {
          r.held = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
        var last = Date.now();
        r.timers.push(setInterval(function () {
          var now = Date.now();
          var gap = now - last;
          last = now;
          r.ticks += 1;
          if (gap > r.maxGapMs) r.maxGapMs = gap;
          if (gap > 2000) r.lateTicks += 1;
        }, 1000));
        r.timers.push(setInterval(function () {
          r.beeps.push({ atMs: Date.now() - loaded, state: ctx.state });
          beep(ctx);
        }, 60000));
        r.onVisibility = function () {
          r.visibility.push({ atMs: Date.now() - loaded, state: document.visibilityState });
        };
        document.addEventListener("visibilitychange", r.onVisibility);
        run = r;
        try {
          await handler.postMessage({ op: "start" });
        } catch (err) {
          await stop();
          throw err;
        }
        return "started: " + mode;
      }

      async function stop() {
        if (!run) return "not started";
        var r = run;
        run = null;
        r.timers.forEach(clearInterval);
        document.removeEventListener("visibilitychange", r.onVisibility);
        if (r.held && r.held.getTracks) r.held.getTracks().forEach(function (t) { t.stop(); });
        if (r.held && r.held.pause) r.held.pause();
        await r.ctx.close();
        await handler.postMessage({ op: "stop" });
        return "stopped";
      }

      async function report() {
        var app = await handler.postMessage({ op: "report" });
        var page = run ? {
          mode: run.mode, startedMs: run.startedMs, nowMs: Date.now() - loaded, ticks: run.ticks,
          maxGapMs: run.maxGapMs, lateTicks: run.lateTicks, pongs: run.pongs,
          beeps: run.beeps, visibility: run.visibility
        } : null;
        return { page: page, sockets: sockets, app: app };
      }

      function pong(n) {
        if (run) run.pongs += 1;
        return n;
      }

      window.chalkProbe = Object.freeze({ start: start, stop: stop, report: report, pong: pong });
    })();
    """
}

/// The delegate of one side of the loopback call.
///
/// It gives each ICE candidate to the other side, and it disables the
/// received audio track so that the phone does not play the microphone.
/// WebRTC can call it from a thread other than the main thread.
nonisolated final class ProbeLoopDelegate: NSObject, RTCPeerConnectionDelegate, @unchecked Sendable {
    weak var other: RTCPeerConnection?

    func peerConnection(_ peerConnection: RTCPeerConnection, didGenerate candidate: RTCIceCandidate) {
        other?.add(candidate) { _ in }
    }

    // The probe disables the new remote track here, so the track plays no audio.
    func peerConnection(
        _ peerConnection: RTCPeerConnection, didAdd rtpReceiver: RTCRtpReceiver, streams mediaStreams: [RTCMediaStream]
    ) {
        rtpReceiver.track?.isEnabled = false
    }

    func peerConnection(_ peerConnection: RTCPeerConnection, didAdd stream: RTCMediaStream) {}

    func peerConnection(_ peerConnection: RTCPeerConnection, didChange stateChanged: RTCSignalingState) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove stream: RTCMediaStream) {}
    func peerConnectionShouldNegotiate(_ peerConnection: RTCPeerConnection) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceConnectionState) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didChange newState: RTCIceGatheringState) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didRemove candidates: [RTCIceCandidate]) {}
    func peerConnection(_ peerConnection: RTCPeerConnection, didOpen dataChannel: RTCDataChannel) {}
}
#endif
