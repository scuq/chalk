package integration

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"net"
	"net/http"
	"strings"
	"testing"

	"github.com/coder/websocket"
	"github.com/google/uuid"

	"github.com/scuq/chalk/internal/auth"
	"github.com/scuq/chalk/internal/proto"
	"github.com/scuq/chalk/internal/store"
)

// 142-5: a device id never changes its owner, and a connection acts for the
// account of its session.
func TestDeviceNeverChangesItsAccount(t *testing.T) {
	h := startPushServer(t)
	mallory := h.userID
	victim := uuid.New()
	name := "vic" + strings.ReplaceAll(victim.String()[:8], "-", "")
	if _, err := h.st.Pool.Exec(ctx(t), `INSERT INTO users (id, handle, username, display_name, email) VALUES ($1,$2,$3,$4,$5)`,
		victim, name, name, name, name+"@cyberdyne.example"); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = h.st.Pool.Exec(context.Background(), `DELETE FROM users WHERE id = $1`, victim) })
	sess, err := h.st.CreateSession(ctx(t), victim, "rebind-test", net.ParseIP("127.0.0.1"))
	if err != nil {
		t.Fatal(err)
	}
	device := uuid.NewString()
	open := func(token []byte, dev string) (*pushConn, error) {
		hdr := http.Header{}
		hdr.Set("Cookie", auth.CookieName+"="+base64.RawURLEncoding.EncodeToString(token))
		c, _, err := websocket.Dial(ctx(t), h.wsURL, &websocket.DialOptions{Subprotocols: []string{proto.Subprotocol}, HTTPHeader: hdr})
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { c.Close(websocket.StatusNormalClosure, "") })
		pc := &pushConn{t: t, c: c}
		pc.send(proto.TypeHello, proto.HelloPayload{DeviceID: dev})
		_, _, err = c.Read(ctx(t)) // the welcome, or the close
		return pc, err
	}
	owner := func(dev string) (id uuid.UUID) {
		if err := h.st.Pool.QueryRow(ctx(t), `SELECT user_id FROM devices WHERE id = $1`, dev).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}
	e := func(n int) string { return base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{9}, n)) }
	identity := proto.PublishIdentityPayload{Generation: 1, X25519Pub: e(32), Ed25519Pub: e(32), SelfSig: e(64)}

	if _, err := open(sess.Token, device); err != nil {
		t.Fatalf("control: the victim connects with the own id: %v", err)
	}
	_, err = open(h.token, device)
	var ce websocket.CloseError
	if !errors.As(err, &ce) || ce.Code != websocket.StatusPolicyViolation || ce.Reason != "device unavailable" {
		t.Errorf("a foreign device id: want 1008 device unavailable, got %v", err)
	}
	if err := h.st.EnsureDeviceForUser(ctx(t), uuid.MustParse(device), mallory, "upload"); !errors.Is(err, store.ErrDeviceOwned) {
		t.Errorf("the upload path: want ErrDeviceOwned, got %v", err)
	}
	if owner(device) != victim {
		t.Error("DEVICE TAKEN OVER")
	}
	if _, err := open(sess.Token, device); err != nil {
		t.Errorf("control: the victim connects again: %v", err)
	}
	// The recovery of a shared browser: the same session, a new id.
	fresh := uuid.NewString()
	pc, err := open(h.token, fresh)
	if err != nil {
		t.Fatalf("a new id: %v", err)
	}
	// The second layer. Even if a row moved, the open connection keeps its account.
	if _, err := h.st.Pool.Exec(ctx(t), `UPDATE devices SET user_id = $2 WHERE id = $1`, fresh, victim); err != nil {
		t.Fatal(err)
	}
	if f := pc.call(proto.TypePublishIdentity, identity); f.Type != proto.TypePublishIdentityAck {
		t.Fatalf("publish: %s %s", f.Type, f.Payload)
	}
	if _, err := h.st.GetActiveIdentityKey(ctx(t), victim); err == nil {
		t.Error("CROSS-ACCOUNT: publish_identity wrote for the victim")
	}
	if _, err := h.st.GetActiveIdentityKey(ctx(t), mallory); err != nil {
		t.Errorf("the identity of the session account is missing: %v", err)
	}
	var blob []byte
	if _, err := h.st.Pool.Exec(ctx(t), `INSERT INTO user_preferences (user_id, prefs) VALUES ($1, '{"secret":"of the victim"}')`, victim); err != nil {
		t.Fatal(err)
	}
	f := pc.call(proto.TypePrefsGet, struct{}{})
	blob = f.Payload
	if bytes.Contains(blob, []byte("of the victim")) {
		t.Error("CROSS-ACCOUNT: prefs_get returned the preferences of the victim")
	}
}
