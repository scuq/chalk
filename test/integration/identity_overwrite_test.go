package integration

import (
	"bytes"
	"encoding/base64"
	"testing"

	"github.com/scuq/chalk/internal/proto"
)

// 142-1: a session alone must not replace the identity key of its account.
// Publishing the same key again stays legal, because each device does it.
func TestSessionCannotReplaceIdentity(t *testing.T) {
	h := startPushServer(t)
	payload := func(b byte) proto.PublishIdentityPayload {
		e := func(n int) string { return base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{b}, n)) }
		return proto.PublishIdentityPayload{Generation: 1, X25519Pub: e(32), Ed25519Pub: e(32), SelfSig: e(64)}
	}
	pc := h.dial(true)
	for _, step := range []string{"first publish", "same key again"} {
		if f := pc.call(proto.TypePublishIdentity, payload(1)); f.Type != proto.TypePublishIdentityAck {
			t.Fatalf("%s: got %s %s", step, f.Type, f.Payload)
		}
	}
	// Another device with only the session cookie.
	f := h.dial(true).call(proto.TypePublishIdentity, payload(2))
	k, err := h.st.GetActiveIdentityKey(ctx(t), h.userID)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(k.Ed25519Pub, bytes.Repeat([]byte{1}, 32)) {
		t.Errorf("IDENTITY REPLACED: the server answered %s and stored the other key", f.Type)
	}
	wantErr(t, f, proto.ErrCodeIdentityExists)
	// The other door: the next generation, with a certificate that nobody signed.
	next := payload(3)
	next.Generation = 2
	next.GenCert = base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{3}, 64))
	wantErr(t, h.dial(true).call(proto.TypePublishIdentity, next), proto.ErrCodeIdentityExists)
	if k, err := h.st.GetActiveIdentityKey(ctx(t), h.userID); err != nil || k.Generation != 1 {
		t.Errorf("GENERATION 2 ACCEPTED: gen=%d err=%v", k.Generation, err)
	}
}
