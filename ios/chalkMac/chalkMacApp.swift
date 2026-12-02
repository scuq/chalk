import SwiftUI

// 138-1: the macOS app. One window shows the server screen or the page of the home server.
@main
struct chalkMacApp: App {
    @State private var model = AppModel()

    var body: some Scene {
        Window("chalk", id: "main") {
            MacContentView(model: model)
                .frame(minWidth: 480, minHeight: 360)
        }
        .defaultSize(width: 1200, height: 800)
        .commands {
            CommandGroup(after: .appSettings) {
                Button("Switch Server…") { model.chooseServer() }
                    .keyboardShortcut("s", modifiers: [.command, .shift])
            }
        }
    }
}

struct MacContentView: View {
    @Bindable var model: AppModel

    /// 138-2a: The tests of `chalkMacTests` run inside this app, with the real bundle identifier and its saved server.
    /// In a test run, the app shows a placeholder and opens no server.
    private let testHost = ProcessInfo.processInfo.environment["XCTestConfigurationFilePath"] != nil

    var body: some View {
        if testHost {
            Text("chalk test host")
        } else if let server = model.server {
            MacWebView(server: server, onFailure: { reason in
                model.loadFailed(reason)
            }, onRefused: { answer in
                model.pageRefused(answer)
            }, onStopped: {
                model.pageStopped()
            }, onSwitchServer: {
                model.chooseServer()
            })
            .id(server)
            // 141-5: Each time a server opens, check it in the background. The task stops when the server changes.
            .task(id: server) { await model.verify(server) }
        } else {
            ServerScreen(model: model)
        }
    }
}
