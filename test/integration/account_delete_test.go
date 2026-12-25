package integration

import (
	"context"
	"testing"
	"time"

	"github.com/coder/websocket"
	"github.com/google/uuid"

	"github.com/scuq/chalk/internal/proto"
	"github.com/scuq/chalk/internal/server"
)

// 161-2: AnnounceAccountDeletion tells the remaining members.
//
// Alice owns a channel with Bob and Carol, and has a DM with Bob. The test
// deletes Alice with PurgeUser, announces the result, and reads the
// channel_event frames that Bob receives. Bob must get "deleted" for the DM,
// and "member_removed" for the channel. The summary of member_removed must
// name the new owner in created_by and must not list Alice. Bob must also
// get "rotate_needed", because Bob is the new owner.
//
// Requires CHALK_TEST_PGURL.
func TestAnnounceAccountDeletion(t *testing.T) {
	st := openStore(t)
	srv, err := server.NewServer(server.Options{
		Listen: "127.0.0.1:0", Store: st, Hub: server.NewHub(), WSConfig: server.DefaultWSConfig(),
	})
	if err != nil {
		t.Fatalf("NewServer: %v", err)
	}
	sctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	go func() { defer close(done); _ = srv.Serve(sctx) }()
	defer func() { cancel(); <-done }()
	url := "http://" + srv.Addr().String()
	waitHealthz(t, url)
	select {
	case <-srv.PubsubReady():
	case <-time.After(5 * time.Second):
		t.Fatal("pubsub not ready")
	}

	alice, bob, carol := newUser(t, st), newUser(t, st), newUser(t, st)
	owned := newChannel(t, st, alice, bob, carol)
	dm := uuid.New()
	if _, err := st.Pool.Exec(ctx(t),
		`INSERT INTO channels (id, name, is_dm, created_by) VALUES ($1,'dm',TRUE,$2)`, dm, alice); err != nil {
		t.Fatalf("dm channel: %v", err)
	}
	t.Cleanup(func() { _, _ = st.PurgeChannel(context.Background(), dm) })
	if _, err := st.Pool.Exec(ctx(t),
		`INSERT INTO channel_members (channel_id, user_id) VALUES ($1,$2),($1,$3)`, dm, alice, bob); err != nil {
		t.Fatalf("dm members: %v", err)
	}

	b := dialAs(t, st, url, uuid.NewString(), bob)
	defer b.Close(websocket.StatusNormalClosure, "")

	ad, err := st.PurgeUser(ctx(t), alice)
	if err != nil {
		t.Fatalf("PurgeUser: %v", err)
	}
	srv.AnnounceAccountDeletion(ad)

	seen := map[string]proto.ChannelSummary{}
	for len(seen) < 3 {
		f := readUntil(t, b, func(f proto.Frame) bool { return f.Type == proto.TypeChannelEvent })
		var p proto.ChannelEventPayload
		if err := f.DecodePayload(&p); err != nil {
			t.Fatal(err)
		}
		seen[p.Kind+" "+p.Channel.ID] = p.Channel
	}
	if _, ok := seen["deleted "+dm.String()]; !ok {
		t.Fatalf("no deleted event for the DM; saw %v", keys(seen))
	}
	removed, ok := seen["member_removed "+owned.String()]
	if !ok {
		t.Fatalf("no member_removed for the owned channel; saw %v", keys(seen))
	}
	if removed.CreatedBy != bob.String() {
		t.Fatalf("member_removed created_by = %q, want the new owner %s", removed.CreatedBy, bob)
	}
	for _, m := range removed.MemberIDs {
		if m == alice.String() {
			t.Fatal("member_removed still lists the deleted user")
		}
	}
	if _, ok := seen["rotate_needed "+owned.String()]; !ok {
		t.Fatalf("no rotate_needed to the new owner; saw %v", keys(seen))
	}
}

// keys returns the keys of m, in no fixed order.
func keys(m map[string]proto.ChannelSummary) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	return out
}
