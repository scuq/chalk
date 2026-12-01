import SwiftUI
import UIKit

struct ContentView: View {
    @State private var model = AppModel()
    // 140-5a: the state of the call screen. The screen lies over the web view while it has a description.
    @State private var call = CallScreenState()

    var body: some View {
        if let server = model.server {
            ChalkWebView(server: server, onFailure: { reason in
                model.loadFailed(reason)
            }, onRefused: { answer in
                model.pageRefused(answer)
            }, onStopped: {
                model.pageStopped()
            }, onSwitchServer: {
                model.chooseServer()
            }, callScreen: call)
            .id(server)
            // 141-5: Each time a server opens, check it in the background. The task stops when the server changes.
            .task(id: server) { await model.verify(server) }
            .ignoresSafeArea(.container)
            // The web view is hidden from VoiceOver while the call screen is on.
            .accessibilityHidden(call.model != nil)
            .overlay {
                if let screen = call.model {
                    CallScreen(model: screen, faces: call.faces, video: call.video, videoRevision: call.videoRevision, pip: call.pip, hold: call.hold) { call.send($0) }
                        .transition(.move(edge: .bottom))
                }
            }
            // 140-6: the window must also start while the user reads the chat, so the anchor is not part of the call screen.
            .overlay { PipAnchor(pip: call.pip).allowsHitTesting(false).accessibilityHidden(true) }
            .animation(.easeOut(duration: 0.16), value: call.model == nil)
            .onChange(of: call.model == nil) { _, hidden in
                // The keyboard of the page must not stay above the call screen.
                if !hidden { UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil) }
            }
            .onDisappear { call.reset() }
        } else {
            ServerScreen(model: model)
        }
    }
}
