import SwiftUI
import WebRTC

/// The call screen (140-5a). It draws a `CallViewModel` and reports what the user does through `send`.
struct CallScreen: View {
    let model: CallViewModel
    let faces: [String: UIImage]
    var video: (String) -> RTCVideoTrack? = { _ in nil }
    var videoRevision = 0
    var pip: CallPip?
    var hold: (Bool) -> Void = { _ in }
    let send: (CallUIAction) -> Void
    @State private var drag: CGFloat = 0
    // The volume that the slider shows while the finger moves it.
    @State private var volume: Double?
    @Environment(\.verticalSizeClass) private var height
    // A phone on its side has room for one low row of cards and controls only.
    private var low: Bool { height == .compact }

    /// A swipe down on the head that goes past this closes the view.
    private static let closeDrag: CGFloat = 90

    private var look: CallLook { CallLook(model.theme) }

    /// The head, the content of the mode, the error line, the foot, and the person sheet.
    var body: some View {
        VStack(spacing: 0) {
            head
            content.frame(maxWidth: .infinity, maxHeight: .infinity)
            if !model.error.isEmpty {
                Text(model.error).font(look.font(13)).foregroundStyle(look.error)
                    .padding(8).frame(maxWidth: .infinity).accessibilityIdentifier("call-error")
            }
            foot
        }
        .background(look.bg.ignoresSafeArea())
        .overlay { if let p = model.person { personSheet(p) } }
        .offset(y: drag)
        .environment(\.colorScheme, model.theme.dark ? .dark : .light)
        .statusBarHidden(false)
        .onChange(of: model.person?.key) { volume = nil }
    }

    // MARK: head

    private var head: some View {
        VStack(spacing: 4) {
            Capsule().fill(look.deco).frame(width: 40, height: 4).padding(.top, 4)
            HStack(spacing: 8) {
                icon("chevron.down", "close the call view") { send(.close) }
                Text(model.title).font(look.font(18)).foregroundStyle(look.bright).lineLimit(1)
                TimelineView(.periodic(from: .now, by: 1)) { t in
                    Text(CallViewModel.duration(from: model.joinedAt, now: t.date))
                        .font(look.font(12)).foregroundStyle(look.dim).monospacedDigit()
                }
                Spacer(minLength: 0)
                icon("gearshape", "voice and video settings") { send(.settings) }
            }
            .padding(.horizontal, 8)
        }
        .padding(.bottom, 4)
        .overlay(alignment: .bottom) { look.border.frame(height: 1) }
        .contentShape(Rectangle())
        .gesture(DragGesture(minimumDistance: 8)
            .onChanged { drag = max(0, $0.translation.height) }
            .onEnded { v in
                if v.translation.height > Self.closeDrag { send(.close) }
                withAnimation(.easeOut(duration: 0.15)) { drag = 0 }
            })
    }

    private func icon(_ name: String, _ label: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: name).font(.system(size: 20, weight: .medium)).foregroundStyle(look.fg)
                .frame(width: 44, height: 44).contentShape(Rectangle())
        }
        .buttonStyle(.plain).accessibilityLabel(label)
    }

    // MARK: content

    @ViewBuilder private var content: some View {
        switch model.mode {
        case "lobby": lobby
        default:
            CallStage(tiles: model.allTiles, focus: model.focus, look: look, faces: faces, video: video,
                      videoRevision: videoRevision, send: send)
        }
    }

    private var lobby: some View {
        ScrollView {
            VStack(spacing: 16) {
                Text(model.title).font(look.font(22)).foregroundStyle(look.bright)
                note(model.lobby.people)
                HStack(spacing: 8) { ForEach(model.stage) { CallFace(tile: $0, look: look, faces: faces, size: 44) } }
                Button { send(.join) } label: {
                    Label(model.lobby.join, systemImage: "mic").font(look.font(16)).foregroundStyle(look.bg)
                        .frame(minWidth: 180, minHeight: 52)
                        .background(look.accent.opacity(model.lobby.canJoin ? 1 : 0.4), in: Capsule())
                }
                .buttonStyle(.plain).disabled(!model.lobby.canJoin)
                ForEach(model.lobby.notes, id: \.self) { note($0) }
            }
            .padding(24).frame(maxWidth: .infinity)
        }
        .defaultScrollAnchor(.center)
    }

    private func note(_ text: String) -> some View {
        Text(text).font(look.font(13)).foregroundStyle(look.dim).multilineTextAlignment(.center)
    }

    // MARK: foot

    private var foot: some View {
        let row = low ? AnyLayout(HStackLayout(spacing: 12)) : AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
        return row {
            HStack(spacing: 8) {
                pill("chat", "bubble.left", dot: model.chatUnread) { send(.chat) }
                    .accessibilityLabel(model.chatUnread ? "chat, unread messages" : "chat")
                if model.canFlip == true {
                    pill("flip", "arrow.triangle.2.circlepath") { send(.flip) }
                        .accessibilityLabel("switch between the front and the back camera")
                }
                if let pip, pip.possible, model.mode != "lobby" {
                    pill("pip", pip.active ? "pip.exit" : "pip.enter") { pip.toggle() }
                        .accessibilityLabel(pip.active ? "close picture in picture" : "open picture in picture")
                }
            }
            if let talk = model.talk, !talk.isEmpty, model.mode != "lobby" {
                CallHold(toTalk: talk == "ptt", muted: model.controls.contains { $0.id == "mute" && $0.pressed }, look: look, low: low, hold: hold)
            }
            if !model.controls.isEmpty {
                HStack(spacing: 8) { ForEach(model.controls) { control($0) } }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 12).padding(.vertical, 8)
        .background(look.elev.ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) { look.border.frame(height: 1) }
    }

    private func pill(_ text: String, _ symbol: String, dot: Bool = false, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 8) {
                Image(systemName: symbol)
                Text(text)
                if dot { Circle().fill(look.unread).frame(width: 8, height: 8) }
            }
            .font(look.font(14)).foregroundStyle(look.fg).padding(.horizontal, 14).frame(minHeight: 44)
            .background(look.bg, in: Capsule()).overlay { Capsule().strokeBorder(look.border) }
        }
        .buttonStyle(.plain)
    }

    private func control(_ c: CallControl) -> some View {
        let tint: Color = switch c.look {
        case "on": look.accent
        case "off": look.warn
        case "leave": look.error
        default: look.fg
        }
        let plain = c.look == "normal"
        return Button { send(.control(c.id)) } label: {
            VStack(spacing: 4) {
                Image(systemName: symbol(c)).font(.system(size: 22)).frame(height: 26)
                Text(c.label).font(look.font(11)).foregroundStyle(plain ? look.dim : tint).lineLimit(1).minimumScaleFactor(0.7)
            }
            .foregroundStyle(tint).frame(maxWidth: .infinity, minHeight: low ? 52 : 64)
            .background(RoundedRectangle(cornerRadius: 12).fill(look.bg))
            .background(RoundedRectangle(cornerRadius: 12).fill(plain ? .clear : tint.opacity(0.14)))
            .overlay { RoundedRectangle(cornerRadius: 12).strokeBorder(plain ? look.border : tint) }
        }
        .buttonStyle(.plain).accessibilityLabel(c.label).accessibilityAddTraits(c.pressed ? .isSelected : [])
    }

    private func symbol(_ c: CallControl) -> String {
        switch c.id {
        case "mute": c.pressed ? "mic.slash" : "mic"
        case "deafen": c.pressed ? "speaker.slash" : "headphones"
        case "speaker": c.pressed ? "speaker.wave.3" : "ear"
        case "camera": c.pressed ? "video" : "video.slash"
        default: "phone.down"
        }
    }

    // MARK: person

    private func personSheet(_ p: CallPerson) -> some View {
        ZStack(alignment: .bottom) {
            Color.black.opacity(0.6).ignoresSafeArea().onTapGesture { send(.personClose) }
                .accessibilityLabel("close").accessibilityAddTraits(.isButton)
            VStack(alignment: .leading, spacing: 0) {
                Capsule().fill(look.deco).frame(width: 40, height: 4).frame(maxWidth: .infinity).padding(.vertical, 8)
                Text(p.title).font(look.font(12)).foregroundStyle(look.dim).padding(.horizontal, 16).padding(.bottom, 8)
                look.border.frame(height: 1)
                HStack(spacing: 12) {
                    Text("volume")
                    // The slider follows the finger. The page answers later with the same value.
                    Slider(value: Binding(get: { volume ?? p.volume }, set: { volume = $0; send(.volume($0)) }), in: 0...2, step: 0.05)
                        .tint(look.accent).accessibilityLabel("volume")
                    Text("\(Int(((volume ?? p.volume) * 100).rounded()))%").monospacedDigit().frame(width: 56, alignment: .trailing)
                }
                .padding(.horizontal, 16).frame(minHeight: 52)
                sheetButton(p.muted ? "unmute for me" : "mute for me") { send(.personMute) }
                if !p.large.isEmpty { sheetButton(p.large) { send(.personLarge) } }
            }
            .font(look.font(15)).foregroundStyle(look.fg).padding(.bottom, 12)
            .background(look.elev.clipShape(UnevenRoundedRectangle(topLeadingRadius: 16, topTrailingRadius: 16)).ignoresSafeArea(edges: .bottom))
            .frame(maxWidth: 560)
        }
    }

    private func sheetButton(_ text: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(text).frame(maxWidth: .infinity, minHeight: 52, alignment: .leading).padding(.horizontal, 16).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }
}

/// The colors and the fonts of a theme. Special theme shapes and seasons are not drawn.
struct CallLook {
    let theme: CallTheme
    /// Makes the colors and fonts of one theme.
    init(_ theme: CallTheme) { self.theme = theme }

    private func color(_ hex: String) -> Color {
        let c = CallTheme.rgb(hex) ?? (0, 0, 0)
        return Color(.sRGB, red: c.0, green: c.1, blue: c.2)
    }
    var bg: Color { color(theme.bg) }
    var elev: Color { color(theme.elev) }
    var fg: Color { color(theme.fg) }
    var dim: Color { color(theme.dim) }
    var bright: Color { color(theme.bright) }
    var deco: Color { color(theme.deco) }
    var border: Color { color(theme.border) }
    var accent: Color { color(theme.accent) }
    var warn: Color { color(theme.warn) }
    var error: Color { color(theme.error) }
    var unread: Color { color(theme.unread) }

    /// Returns the system font of the theme kind. The size is `size` times the text scale of the theme.
    /// The page fonts are not available in the app.
    func font(_ size: CGFloat) -> Font {
        let design: Font.Design = theme.font == "mono" ? .monospaced : theme.font == "serif" ? .serif : .default
        return .system(size: size * theme.scale, design: design)
    }
}

/// Three bars that move while a person speaks.
struct CallLevel: View {
    let on: Bool
    let color: Color
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var up = false

    var body: some View {
        HStack(alignment: .center, spacing: 3) {
            ForEach([8.0, 18.0, 12.0], id: \.self) { h in
                Capsule().fill(color).frame(width: 3, height: on ? h : 4).scaleEffect(y: on && up ? 0.45 : 1)
            }
        }
        .frame(height: 18)
        .animation(on && !still ? .easeInOut(duration: 0.7).repeatForever(autoreverses: true) : .default, value: up)
        .onAppear { up = on && !still }
        .onChange(of: on) { up = on && !still }
        .accessibilityHidden(true)
    }
}

/// The border of a tile. It is bright while the person speaks.
struct CallRing: View {
    let on: Bool
    let look: CallLook
    let radius: CGFloat

    var body: some View {
        RoundedRectangle(cornerRadius: radius).strokeBorder(on ? look.accent : look.border, lineWidth: on ? 2 : 1)
    }
}

/// The button of push to talk and push to mute (140-4). It counts only while a finger is on it, or after a VoiceOver double tap.
struct CallHold: View {
    let toTalk: Bool
    let muted: Bool
    let look: CallLook
    let low: Bool
    let hold: (Bool) -> Void
    // A gesture state goes back by itself when the system cancels the touch.
    @GestureState private var finger = false
    // VoiceOver cannot hold, so a double tap switches.
    @State private var switched = false
    @Environment(\.scenePhase) private var phase

    private var held: Bool { finger || switched }
    private var text: String { toTalk ? (held ? "talking" : "hold to talk") : (held ? "silent" : "hold to mute") }

    var body: some View {
        let on = held && !muted
        Label(muted ? "muted" : text, systemImage: toTalk == held ? "mic.fill" : "mic.slash.fill")
            .font(look.font(15)).foregroundStyle(on ? look.bg : look.fg)
            .frame(maxWidth: .infinity, minHeight: low ? 44 : 56)
            .background(on ? (toTalk ? look.accent : look.warn) : look.bg, in: RoundedRectangle(cornerRadius: 14))
            .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(look.border) }
            .contentShape(Rectangle())
            .gesture(DragGesture(minimumDistance: 0).updating($finger) { _, state, _ in state = true })
            .onChange(of: held) { hold(held) }
            .onChange(of: phase) { if phase != .active { switched = false; hold(false) } }
            .onDisappear { hold(false) }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(toTalk ? "push to talk" : "push to mute")
            .accessibilityValue(held ? "on" : "off")
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { switched.toggle() }
    }
}
