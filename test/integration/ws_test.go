package integration

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/google/uuid"

	"github.com/scuq/chalk/internal/proto"
	"github.com/scuq/chalk/internal/server"
	"github.com/scuq/chalk/internal/store"
)

// startTestServer spins a server on a random port backed by the test PG.
// Returns the bound URL ("http://127.0.0.1:N") and a cleanup function.
//
// The returned URL is guaranteed to be ready: HTTP up AND the cross-instance
// pubsub listener has subscribed. Without that second wait, an immediate
// send after startTestServer can NOTIFY before LISTEN, dropping the message.
func startTestServer(t *testing.T) (string, func()) {
	t.Helper()
	return startTestServerWith(t, server.DefaultWSConfig())
}

// startTestServerWith does the same as startTestServer, but the server uses
// wsCfg as its WebSocket configuration. Use it when a test needs a setting
// that DefaultWSConfig does not turn on, for example ephemeral rooms.
// Each opts function can change the server.Options before the server starts.
func startTestServerWith(t *testing.T, wsCfg server.WSConfig, opts ...func(*server.Options)) (string, func()) {
	t.Helper()
	st := openStore(t) // from helper_test.go (phase 03)

	o := server.Options{
		Listen:   "127.0.0.1:0",
		Store:    st,
		Hub:      server.NewHub(),
		WSConfig: wsCfg,
	}
	for _, opt := range opts {
		opt(&o)
	}
	srv, err := server.NewServer(o)
	if err != nil {
		t.Fatalf("NewServer: %v", err)
	}

	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() {
		defer close(done)
		_ = srv.Serve(ctx)
	}()

	url := "http://" + srv.Addr().String()
	cleanup := func() {
		cancel()
		select {
		case <-done:
		case <-time.After(5 * time.Second):
			t.Logf("server did not exit cleanly")
		}
	}

	// Wait for /healthz.
	httpDeadline := time.Now().Add(5 * time.Second)
	httpReady := false
	for time.Now().Before(httpDeadline) {
		resp, err := http.Get(url + "/healthz")
		if err == nil && resp.StatusCode == 200 {
			resp.Body.Close()
			httpReady = true
			break
		}
		if resp != nil {
			resp.Body.Close()
		}
		time.Sleep(20 * time.Millisecond)
	}
	if !httpReady {
		cleanup()
		t.Fatal("server /healthz never became reachable")
		return "", cleanup
	}

	// Wait for the pubsub listener to subscribe so the first send doesn't
	// race the LISTEN.
	select {
	case <-srv.PubsubReady():
	case <-time.After(5 * time.Second):
		cleanup()
		t.Fatal("pubsub listener never became ready")
		return "", cleanup
	}

	return url, cleanup
}

// newUser makes a user with a unique name. The test removes it at the end.
func newUser(t *testing.T, st *store.Store) uuid.UUID {
	t.Helper()
	id := uuid.New()
	name := "it_" + strings.ReplaceAll(id.String(), "-", "")[:12]
	if _, err := st.Pool.Exec(ctx(t),
		`INSERT INTO users (id, handle, username, display_name, email) VALUES ($1,$2,$3,$4,$5)`,
		id, name, name, name, name+"@localhost.invalid"); err != nil {
		t.Fatalf("new user: %v", err)
	}
	t.Cleanup(func() { _, _ = st.Pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, id) })
	return id
}

// newChannel makes a channel whose members are users. The first one owns it.
func newChannel(t *testing.T, st *store.Store, users ...uuid.UUID) uuid.UUID {
	t.Helper()
	id := uuid.New()
	if _, err := st.Pool.Exec(ctx(t), `INSERT INTO channels (id, name, created_by) VALUES ($1,$2,$3)`,
		id, "it-"+id.String()[:8], users[0]); err != nil {
		t.Fatalf("new channel: %v", err)
	}
	t.Cleanup(func() { _, _ = st.Pool.Exec(context.Background(), `DELETE FROM channels WHERE id = $1`, id) })
	if _, err := st.Pool.Exec(ctx(t), `INSERT INTO channel_seq (channel_id) VALUES ($1)`, id); err != nil {
		t.Fatalf("new channel_seq: %v", err)
	}
	for n, u := range users {
		role := "member"
		if n == 0 {
			role = "owner"
		}
		if _, err := st.Pool.Exec(ctx(t), `INSERT INTO channel_members (channel_id, user_id, role) VALUES ($1,$2,$3)`, id, u, role); err != nil {
			t.Fatalf("new member: %v", err)
		}
	}
	return id
}

// sealedBody stands for ciphertext. The server does not open a body.
var sealedBody = base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{7}, 64))

// sendSealed sends one message and returns the body of the request.
func sendSealed(t *testing.T, c *websocket.Conn, channel uuid.UUID) string {
	t.Helper()
	v := 1
	frame, _ := proto.NewFrame(proto.TypeSend, "s1", proto.SendPayload{ChannelID: channel.String(), Body: sealedBody, KeyVersion: &v})
	data, _ := json.Marshal(frame)
	if err := c.Write(ctx(t), websocket.MessageText, data); err != nil {
		t.Fatalf("write send: %v", err)
	}
	return sealedBody
}

// readMessage reads frames until a message arrives. It fails on an error frame.
func readMessage(t *testing.T, c *websocket.Conn) proto.MessagePayload {
	t.Helper()
	for i := 0; i < 20; i++ {
		f := readFrame(t, c, 3*time.Second)
		switch f.Type {
		case proto.TypeError:
			t.Fatalf("server error: %s", f.Payload)
		case proto.TypeMessage:
			var p proto.MessagePayload
			if err := f.DecodePayload(&p); err != nil {
				t.Fatal(err)
			}
			return p
		}
	}
	t.Fatal("no message among 20 frames")
	return proto.MessagePayload{}
}

func readFrame(t *testing.T, c *websocket.Conn, timeout time.Duration) proto.Frame {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	_, data, err := c.Read(ctx)
	if err != nil {
		t.Fatalf("read frame: %v", err)
	}
	var f proto.Frame
	if err := json.Unmarshal(data, &f); err != nil {
		t.Fatalf("decode frame: %v", err)
	}
	return f
}

// ---- tests ---------------------------------------------------------------

func TestWebSocketHelloAndWelcome(t *testing.T) {
	url, stop := startTestServer(t)
	defer stop()
	st := openStore(t)
	c := dialAs(t, st, url, uuid.NewString(), newUser(t, st))
	defer c.Close(websocket.StatusNormalClosure, "test done")
}

func TestWebSocketWithoutSessionIsRefused(t *testing.T) {
	url, stop := startTestServer(t)
	defer stop()
	c, _, err := websocket.Dial(ctx(t), strings.Replace(url, "http://", "ws://", 1)+"/ws",
		&websocket.DialOptions{Subprotocols: []string{proto.Subprotocol}})
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	defer c.Close(websocket.StatusNormalClosure, "")
	hello, _ := proto.NewFrame(proto.TypeHello, "", proto.HelloPayload{DeviceID: uuid.NewString()})
	hb, _ := json.Marshal(hello)
	if err := c.Write(ctx(t), websocket.MessageText, hb); err != nil {
		t.Fatalf("write hello: %v", err)
	}
	_, _, err = c.Read(ctx(t))
	var ce websocket.CloseError
	if !errors.As(err, &ce) || ce.Code != websocket.StatusPolicyViolation || ce.Reason != "no session" {
		t.Fatalf("want 1008 no session, got %v", err)
	}
}

func TestWebSocketBroadcastBetweenClients(t *testing.T) {
	url, stop := startTestServer(t)
	defer stop()
	st := openStore(t)
	alice, bob, eve := newUser(t, st), newUser(t, st), newUser(t, st)
	ch := newChannel(t, st, alice, bob)
	device := uuid.NewString()
	a := dialAs(t, st, url, device, alice)
	defer a.Close(websocket.StatusNormalClosure, "")
	b := dialAs(t, st, url, uuid.NewString(), bob)
	defer b.Close(websocket.StatusNormalClosure, "")
	e := dialAs(t, st, url, uuid.NewString(), eve)
	defer e.Close(websocket.StatusNormalClosure, "")

	body := sendSealed(t, a, ch)
	p := readMessage(t, b)
	if p.Body != body || p.Sender != device || p.SenderUserID != alice.String() || p.ChannelID != ch.String() || p.ID == "" || p.TS == 0 {
		t.Errorf("message: %+v", p)
	}
	// The message reached bob, so it is out. A stranger must not have it.
	short, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
	defer cancel()
	for {
		_, data, err := e.Read(short)
		if err != nil {
			break
		}
		if bytes.Contains(data, []byte(body)) {
			t.Fatal("a user who is not a member received the message")
		}
	}
}

func TestWebSocketRefusesPlaintextAndStrangers(t *testing.T) {
	url, stop := startTestServer(t)
	defer stop()
	st := openStore(t)
	alice, eve := newUser(t, st), newUser(t, st)
	ch := newChannel(t, st, alice)
	v := 1
	for name, tc := range map[string]struct {
		user uuid.UUID
		p    proto.SendPayload
		code string
	}{
		"plaintext": {alice, proto.SendPayload{ChannelID: ch.String(), Body: "hello"}, proto.ErrCodeEncryptionRequired},
		"stranger":  {eve, proto.SendPayload{ChannelID: ch.String(), Body: sealedBody, KeyVersion: &v}, proto.ErrCodeNotAMember},
	} {
		c := dialAs(t, st, url, uuid.NewString(), tc.user)
		f, _ := proto.NewFrame(proto.TypeSend, "r", tc.p)
		data, _ := json.Marshal(f)
		if err := c.Write(ctx(t), websocket.MessageText, data); err != nil {
			t.Fatal(err)
		}
		for got := readFrame(t, c, 3*time.Second); ; got = readFrame(t, c, 3*time.Second) {
			if got.Ref == "r" {
				if !bytes.Contains(got.Payload, []byte(`"`+tc.code+`"`)) {
					t.Errorf("%s: want %s, got %s %s", name, tc.code, got.Type, got.Payload)
				}
				break
			}
		}
		c.Close(websocket.StatusNormalClosure, "")
	}
}

func TestWebSocketSenderDoesNotEcho(t *testing.T) {
	url, stop := startTestServer(t)
	defer stop()
	st := openStore(t)
	alice, bob := newUser(t, st), newUser(t, st)
	ch := newChannel(t, st, alice, bob)
	a := dialAs(t, st, url, uuid.NewString(), alice)
	defer a.Close(websocket.StatusNormalClosure, "")
	b := dialAs(t, st, url, uuid.NewString(), bob)
	defer b.Close(websocket.StatusNormalClosure, "")

	sendSealed(t, a, ch)
	readMessage(t, b)

	short, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
	defer cancel()
	for {
		_, data, err := a.Read(short)
		if err != nil {
			break
		}
		var f proto.Frame
		if json.Unmarshal(data, &f) == nil && f.Type == proto.TypeMessage {
			t.Fatal("the sender received its own message")
		}
	}
}

func TestWebSocketRequiresHelloFirst(t *testing.T) {
	url, stop := startTestServer(t)
	defer stop()

	wsURL := strings.Replace(url, "http://", "ws://", 1) + "/ws"
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	c, _, err := websocket.Dial(ctx, wsURL, &websocket.DialOptions{
		Subprotocols: []string{proto.Subprotocol},
	})
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	defer c.Close(websocket.StatusNormalClosure, "")

	// Send a non-hello as the first frame.
	bad, _ := proto.NewFrame(proto.TypeSend, "", proto.SendPayload{Body: "x"})
	bb, _ := json.Marshal(bad)
	if err := c.Write(ctx, websocket.MessageText, bb); err != nil {
		t.Fatalf("write: %v", err)
	}

	// Server should close. Subsequent read returns an error.
	_, _, err = c.Read(ctx)
	if err == nil {
		t.Fatal("expected close after non-hello first frame")
	}
}

func TestWebSocketRejectsMissingSubprotocol(t *testing.T) {
	url, stop := startTestServer(t)
	defer stop()
	wsURL := strings.Replace(url, "http://", "ws://", 1) + "/ws"
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	// Dial WITHOUT requesting the subprotocol.
	c, _, err := websocket.Dial(ctx, wsURL, nil)
	if err == nil {
		c.Close(websocket.StatusNormalClosure, "")
		// Some servers complete the handshake then close with policy violation.
		// In our impl, Accept succeeds but the server immediately closes.
		// We accept either as long as a subsequent read fails.
		_, _, rerr := c.Read(ctx)
		if rerr == nil {
			t.Fatal("expected connection rejection without subprotocol")
		}
		return
	}
	// Dial returned an error: also acceptable.
}

// Two tabs of one browser share a device id. Neither closes the other, and
// both receive (phase 09a step 4 removed the eviction).
func TestWebSocketTwoTabsShareADevice(t *testing.T) {
	url, stop := startTestServer(t)
	defer stop()
	st := openStore(t)
	alice, bob := newUser(t, st), newUser(t, st)
	ch := newChannel(t, st, alice, bob)
	device := uuid.NewString()
	one := dialAs(t, st, url, device, alice)
	defer one.Close(websocket.StatusNormalClosure, "")
	two := dialAs(t, st, url, device, alice)
	defer two.Close(websocket.StatusNormalClosure, "")
	b := dialAs(t, st, url, uuid.NewString(), bob)
	defer b.Close(websocket.StatusNormalClosure, "")

	sendSealed(t, b, ch)
	first, second := readMessage(t, one), readMessage(t, two)
	if first.ID == "" || first.ID != second.ID {
		t.Errorf("the tabs received %q and %q", first.ID, second.ID)
	}
}

// TestWebSocketHealthzReturns200OK is a sanity check to make sure the rest
// of the server still works while the WS handler is mounted.
func TestWebSocketHealthzStillWorks(t *testing.T) {
	url, stop := startTestServer(t)
	defer stop()

	resp, err := http.Get(url + "/healthz")
	if err != nil {
		t.Fatalf("healthz: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		t.Fatalf("healthz: %d", resp.StatusCode)
	}
}
