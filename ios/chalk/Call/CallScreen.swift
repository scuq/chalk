import SwiftUI
import WebRTC

/// The call screen (140-5a). It draws a `CallViewModel` and reports what the user does through `send`.
struct CallScreen: View {
    let model: CallViewModel
    let faces: [String: UIImage]
    var video: (String) -> RTCVideoTrack? = { _ in nil }
    var videoRevision = 0
    let send: (CallUIAction) -> Void
    @Environment(\.scenePhase) private var phase
    @State private var drag: CGFloat = 0
    // The volume that the slider shows while the finger moves it.
    @State private var volume: Double?
    @Environment(\.verticalSizeClass) private var height
    // A phone on its side has room for one low row of cards and controls only.
    private var low: Bool { height == .compact }
    // The column count of the page, with a floor of two on a phone on its side.
    private var columns: Int { low ? max(2, model.columns) : max(1, model.columns) }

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
        case "video": videoStage
        default: cards
        }
    }

    private var lobby: some View {
        ScrollView {
            VStack(spacing: 16) {
                Text(model.title).font(look.font(22)).foregroundStyle(look.bright)
                note(model.lobby.people)
                HStack(spacing: 8) { ForEach(model.stage) { face($0, 44) } }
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

    private var cards: some View {
        ScrollView {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: columns), spacing: 8) {
                ForEach(model.stage) { t in
                    Button { send(.tile(t.key)) } label: { card(t, height: columns == 1 ? 150 : 104) }
                        .buttonStyle(.plain).accessibilityLabel(label(t))
                }
            }
            .padding(8)
        }
    }

    private func card(_ t: CallTile, height: CGFloat) -> some View {
        ZStack {
            if t.source?.isEmpty == false {
                picture(t, 72)
            } else {
                face(t, height >= 150 ? 72 : 48).offset(y: height >= 150 ? 0 : 8)
            }
            VStack {
                HStack(alignment: .top) {
                    Text(t.name).font(look.font(13)).foregroundStyle(look.fg).lineLimit(1)
                        .padding(.horizontal, t.source?.isEmpty == false ? 8 : 0).padding(.vertical, 2)
                        .background(.black.opacity(t.source?.isEmpty == false ? 0.7 : 0), in: RoundedRectangle(cornerRadius: 4))
                    Spacer(minLength: 4)
                    badge(t)
                }
                Spacer()
                HStack { Spacer(); CallLevel(on: t.speaking, color: t.speaking ? look.accent : look.deco) }
            }
            .padding(10)
        }
        .frame(height: height).frame(maxWidth: .infinity)
        .background(look.elev)
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay { CallRing(on: t.speaking, look: look, radius: 12) }
        .contentShape(Rectangle())
    }

    private var videoStage: some View {
        VStack(spacing: 8) {
            let rows = stride(from: 0, to: model.stage.count, by: columns).map {
                Array(model.stage[$0..<min($0 + columns, model.stage.count)])
            }
            VStack(spacing: 8) {
                ForEach(rows.indices, id: \.self) { r in
                    HStack(spacing: 8) { ForEach(rows[r]) { videoTile($0) } }
                }
            }
            .overlay(alignment: .topTrailing) {
                if let c = model.corner {
                    ZStack { Color.black; picture(c, 40) }.frame(width: 84, height: 112)
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                        .overlay { RoundedRectangle(cornerRadius: 8).strokeBorder(look.border) }.padding(8)
                }
            }
            if !model.strip.isEmpty {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: 8) { ForEach(model.strip) { chip($0) } }
                }
                .frame(height: 56)
            }
        }
        .padding(8)
    }

    /// The video of a tile, or the face while there is none.
    @ViewBuilder private func picture(_ t: CallTile, _ size: CGFloat) -> some View {
        if let source = t.source, !source.isEmpty, let track = video(source) {
            CallVideo(track: track, whole: t.badge == "screen", active: phase != .background)
                .id(source).scaleEffect(x: t.mirror == true ? -1 : 1).accessibilityHidden(true)
        } else {
            face(t, size).frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }

    private func videoTile(_ t: CallTile) -> some View {
        ZStack(alignment: .bottomLeading) {
            Color.black
            picture(t, 72)
            HStack(spacing: 8) {
                Text(t.name).font(look.font(12)).foregroundStyle(look.fg).lineLimit(1)
                if t.speaking { CallLevel(on: true, color: look.accent) }
                badge(t)
            }
            .padding(.horizontal, 8).padding(.vertical, 2)
            .background(.black.opacity(0.7), in: RoundedRectangle(cornerRadius: 4)).padding(8)
        }
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .overlay { CallRing(on: t.speaking, look: look, radius: 12) }
        .contentShape(Rectangle())
        .onTapGesture(count: 2) { send(.tileDouble(t.key)) }
        .onTapGesture { send(.tile(t.key)) }
        .accessibilityElement(children: .ignore).accessibilityLabel(label(t)).accessibilityAddTraits(.isButton)
    }

    private func chip(_ t: CallTile) -> some View {
        Button { send(.tile(t.key)) } label: {
            HStack(spacing: 8) {
                face(t, 32)
                Text(t.name).font(look.font(12)).foregroundStyle(look.fg).lineLimit(1)
                Spacer(minLength: 0)
                badge(t)
            }
            .padding(.horizontal, 8).frame(minWidth: 120, minHeight: 54)
            .background(look.elev, in: RoundedRectangle(cornerRadius: 10))
            .overlay { CallRing(on: t.speaking, look: look, radius: 10) }
        }
        .buttonStyle(.plain).accessibilityLabel(label(t))
    }

    private func face(_ t: CallTile, _ size: CGFloat) -> some View {
        ZStack {
            Circle().fill(look.bg)
            Text(t.letter).font(look.font(size * 0.42)).foregroundStyle(look.bright)
            if let image = faces[t.face] {
                Image(uiImage: image).resizable().scaledToFill()
            }
        }
        .frame(width: size, height: size).clipShape(Circle())
        .overlay { Circle().strokeBorder(look.border) }
        .accessibilityHidden(true)
    }

    @ViewBuilder private func badge(_ t: CallTile) -> some View {
        switch t.badge {
        case "muted": Image(systemName: "mic.slash.fill").font(.system(size: 13)).foregroundStyle(look.warn)
        case "deafened": Image(systemName: "speaker.slash.fill").font(.system(size: 13)).foregroundStyle(look.warn)
        case "screen": Image(systemName: "rectangle.on.rectangle").font(.system(size: 13)).foregroundStyle(look.dim)
        default: EmptyView()
        }
    }

    private func label(_ t: CallTile) -> String {
        [t.name, t.badge, t.speaking ? "speaking" : ""].filter { !$0.isEmpty }.joined(separator: ", ")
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
