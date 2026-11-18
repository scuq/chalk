import SwiftUI

struct ContentView: View {
    @State private var model = AppModel()

    var body: some View {
        if let server = model.server {
            ChalkWebView(server: server, onFailure: { reason in
                model.loadFailed(reason)
            }, onSwitchServer: {
                model.chooseServer()
            })
            .id(server)
            .ignoresSafeArea(.container)
        } else {
            ServerScreen(model: model)
        }
    }
}
