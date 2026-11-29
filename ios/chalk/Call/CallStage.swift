import SwiftUI
import WebRTC

/// The people and the screen shares of a call (140-5d).
struct CallStage: View {
    let tiles: [CallTile]
    let focus: String?
    let look: CallLook
    let faces: [String: UIImage]
    let video: (String) -> RTCVideoTrack?
    let videoRevision: Int
    let send: (CallUIAction) -> Void

    @State private var order = CallOrder()
    @State private var page: Int? = 0
    /// Where the user put the own camera. It stays there when the camera goes off and on.
    @State private var corner = Alignment.topTrailing
    @Environment(\.scenePhase) private var phase

    private static let dotsHeight: CGFloat = 28

    var body: some View {
        GeometryReader { g in
            let area = CGSize(width: max(0, g.size.width - 16), height: max(0, g.size.height - 16))
            Group {
                switch CallLayout.of(tiles, focus: focus) {
                case .pair(let main, let float): pair(main, float, area)
                case .focus(let key): large(key, area)
                case .grid: grid(area)
                }
            }
            .frame(width: area.width, height: area.height)
            .padding(8)
        }
    }

    private func tile(_ key: String) -> CallTile? { tiles.first { $0.key == key } }

    private func view(_ t: CallTile, small: Bool = false, active: Bool = true) -> some View {
        CallTileView(tile: t, look: look, faces: faces, track: t.source.flatMap { $0.isEmpty ? nil : video($0) },
                     small: small, active: active && phase != .background, send: send)
    }

    // MARK: one person

    private func pair(_ main: String, _ float: String?, _ area: CGSize) -> some View {
        ZStack {
            if let t = tile(main) { view(t) }
            if let float, let t = tile(float) { CallFloat(area: area, tall: area.height >= area.width, corner: $corner) { view(t, small: true) } }
        }
    }

    // MARK: one large tile and a strip

    private func large(_ key: String, _ area: CGSize) -> some View {
        let tall = area.height >= area.width
        // You come last.
        let rest = tiles.filter { $0.key != key && !$0.isSelf } + tiles.filter { $0.key != key && $0.isSelf }
        let side = tall ? min(area.height * 0.28, 170) : min(area.width * 0.22, 190)
        let layout = tall ? AnyLayout(VStackLayout(spacing: CallGrid.gap)) : AnyLayout(HStackLayout(spacing: CallGrid.gap))
        return layout {
            if let t = tile(key) { view(t).frame(maxWidth: .infinity, maxHeight: .infinity) }
            ScrollView(tall ? .horizontal : .vertical, showsIndicators: false) {
                let strip = tall ? AnyLayout(HStackLayout(spacing: CallGrid.gap)) : AnyLayout(VStackLayout(spacing: CallGrid.gap))
                strip {
                    ForEach(rest) { t in
                        view(t, small: true).frame(width: tall ? side * 0.75 : side, height: tall ? side : side * 0.75)
                    }
                }
                .frame(minWidth: tall ? area.width : nil, minHeight: tall ? nil : area.height)
            }
            .frame(width: tall ? nil : side, height: tall ? side : nil)
        }
    }

    // MARK: pages

    private func grid(_ area: CGSize) -> some View {
        let capacity = CallGrid.capacity(area)
        // The own tile counts, so the pages follow the tiles and not the last order.
        let many = tiles.count > capacity
        let room = CGSize(width: area.width, height: area.height - (many ? Self.dotsHeight : 0))
        let perPage = many ? min(capacity, CallGrid.capacity(room)) : capacity
        let pages = order.pages(capacity: perPage)
        let current = min(page ?? 0, max(0, pages.count - 1))
        return VStack(spacing: 0) {
            ScrollView(.horizontal, showsIndicators: false) {
                LazyHStack(spacing: 0) {
                    ForEach(pages.indices, id: \.self) { i in
                        // Each page has the tile size of a full page, so a swipe changes no size.
                        sheet(pages[i], CallGrid.best(many ? perPage : pages[i].count, in: room), active: abs(i - current) <= 1)
                            .frame(width: room.width, height: room.height)
                            .id(i)
                    }
                }
                .scrollTargetLayout()
            }
            .scrollTargetBehavior(.paging)
            .scrollPosition(id: $page)
            .scrollDisabled(pages.count < 2)
            if many { dots(pages, current).frame(height: Self.dotsHeight) }
        }
        .onAppear { update(perPage, current) }
        .onChange(of: tiles) { update(perPage, current) }
        .onChange(of: perPage) { update(perPage, current) }
        .onChange(of: pages.count) { _, n in if (page ?? 0) >= n { page = max(0, n - 1) } }
        .task(id: "\(perPage) \(many) \(current)") {
            // A person can speak on without a change of the description.
            while many, !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(500))
                guard !Task.isCancelled else { return }
                update(perPage, current)
            }
        }
    }

    private func update(_ capacity: Int, _ current: Int) {
        var next = order
        next.update(tiles, capacity: capacity, now: ProcessInfo.processInfo.systemUptime, canMove: current == 0)
        if next.keys != order.keys {
            withAnimation(order.keys.isEmpty ? nil : .easeInOut(duration: 0.25)) { order = next }
        } else {
            order = next
        }
    }

    private func sheet(_ keys: [String], _ grid: CallGrid, active: Bool) -> some View {
        VStack(spacing: CallGrid.gap) {
            ForEach(Array(stride(from: 0, to: keys.count, by: grid.columns)), id: \.self) { start in
                HStack(spacing: CallGrid.gap) {
                    ForEach(keys[start..<min(start + grid.columns, keys.count)], id: \.self) { key in
                        if let t = tile(key) { view(t, active: active).frame(width: grid.tile.width, height: grid.tile.height) }
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    private func dots(_ pages: [[String]], _ current: Int) -> some View {
        // Someone speaks on a page that is not in view.
        let away = pages.indices.filter { $0 != current }.flatMap { i in pages[i].map { (i, $0) } }
            .first { tile($0.1)?.speaking == true }
        return ZStack {
            HStack(spacing: 8) {
                ForEach(pages.indices, id: \.self) { i in
                    Circle().fill(i == current ? look.accent : look.deco).frame(width: 7, height: 7)
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("page \(current + 1) of \(pages.count)")
            if let away, let t = tile(away.1) {
                HStack {
                    Spacer()
                    Button { withAnimation { page = away.0 } } label: {
                        HStack(spacing: 4) {
                            CallLevel(on: true, color: look.accent)
                            Text(t.name).lineLimit(1)
                            Image(systemName: away.0 > current ? "chevron.right" : "chevron.left")
                        }
                        .font(look.font(12)).foregroundStyle(look.fg).frame(maxWidth: 130)
                    }
                    .buttonStyle(.plain).accessibilityLabel("\(t.name) is speaking, show")
                }
            }
        }
    }
}

/// One person or one screen share.
struct CallTileView: View {
    let tile: CallTile
    let look: CallLook
    let faces: [String: UIImage]
    let track: RTCVideoTrack?
    let small: Bool
    let active: Bool
    let send: (CallUIAction) -> Void

    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .bottomLeading) {
                (track == nil ? look.elev : Color.black)
                if let track {
                    CallVideo(track: track, whole: tile.badge == "screen", active: active)
                        .id(tile.source).scaleEffect(x: tile.mirror == true ? -1 : 1).accessibilityHidden(true)
                } else {
                    CallFace(tile: tile, look: look, faces: faces, size: min(140, min(g.size.width, g.size.height) * 0.42))
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                name
            }
            .frame(width: g.size.width, height: g.size.height)
        }
        .clipShape(RoundedRectangle(cornerRadius: radius))
        .overlay { CallRing(on: tile.speaking, look: look, radius: radius) }
        .contentShape(Rectangle())
        .onTapGesture(count: 2) { send(.tileDouble(tile.key)) }
        .onTapGesture { send(.tile(tile.key)) }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([tile.name, tile.badge, tile.speaking ? "speaking" : ""].filter { !$0.isEmpty }.joined(separator: ", "))
        .accessibilityAddTraits(.isButton)
    }

    private var radius: CGFloat { small ? 10 : 14 }

    private var name: some View {
        HStack(spacing: 6) {
            switch tile.badge {
            case "muted": Image(systemName: "mic.slash.fill").foregroundStyle(look.warn)
            case "deafened": Image(systemName: "speaker.slash.fill").foregroundStyle(look.warn)
            case "screen": Image(systemName: "rectangle.on.rectangle").foregroundStyle(look.dim)
            default: if tile.speaking { CallLevel(on: true, color: look.accent) }
            }
            Text(tile.name).lineLimit(1).foregroundStyle(track == nil ? look.fg : .white)
        }
        .font(look.font(small ? 11 : 13))
        .padding(.horizontal, small ? 6 : 8).padding(.vertical, small ? 2 : 4)
        .background(.black.opacity(track == nil ? 0 : 0.6), in: RoundedRectangle(cornerRadius: 6))
        .padding(small ? 4 : 8)
    }
}

/// The picture of a person, or the letter.
struct CallFace: View {
    let tile: CallTile
    let look: CallLook
    let faces: [String: UIImage]
    let size: CGFloat

    var body: some View {
        ZStack {
            Circle().fill(look.bg)
            Text(tile.letter).font(look.font(size * 0.42)).foregroundStyle(look.bright)
            if let image = faces[tile.face] {
                Image(uiImage: image).resizable().scaledToFill()
            }
        }
        .frame(width: size, height: size).clipShape(Circle())
        .overlay { Circle().strokeBorder(look.border) }
        .accessibilityHidden(true)
    }
}

/// The own camera above the stage. It can be dragged to each corner.
struct CallFloat<Content: View>: View {
    let area: CGSize
    let tall: Bool
    @Binding var corner: Alignment
    @ViewBuilder let content: () -> Content
    @GestureState private var drag = CGSize.zero

    private var size: CGSize {
        let long = min(160, max(area.width, area.height) * 0.28)
        return tall ? CGSize(width: long * 0.75, height: long) : CGSize(width: long, height: long * 0.75)
    }

    var body: some View {
        content()
            .frame(width: size.width, height: size.height)
            .shadow(color: .black.opacity(0.5), radius: 6)
            .offset(drag)
            .padding(10)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: corner)
            .gesture(DragGesture(minimumDistance: 10)
                .updating($drag) { v, state, _ in state = v.translation }
                .onEnded { v in
                    let at = CGPoint(x: center.x + v.predictedEndTranslation.width, y: center.y + v.predictedEndTranslation.height)
                    withAnimation(.spring(duration: 0.3)) {
                        corner = Alignment(horizontal: at.x < area.width / 2 ? .leading : .trailing,
                                           vertical: at.y < area.height / 2 ? .top : .bottom)
                    }
                })
    }

    private var center: CGPoint {
        CGPoint(x: corner.horizontal == .leading ? size.width / 2 : area.width - size.width / 2,
                y: corner.vertical == .top ? size.height / 2 : area.height - size.height / 2)
    }
}
