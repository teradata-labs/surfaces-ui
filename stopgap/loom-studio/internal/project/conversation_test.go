package project

import "testing"

func TestConversationIsKeptWithTheProject(t *testing.T) {
	s, err := NewStore(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	p, err := s.Create("Renewals", "")
	if err != nil {
		t.Fatal(err)
	}
	if got, err := s.Conversation(p.ID); err != nil || got != "" {
		t.Fatalf("a new project has no conversation, got %q, %v", got, err)
	}
	if err := s.SaveConversation(p.ID, `{"messages":[]}`); err != nil {
		t.Fatal(err)
	}
	if got, _ := s.Conversation(p.ID); got != `{"messages":[]}` {
		t.Fatalf("got %q", got)
	}
	if err := s.SaveConversation(p.ID, "not json"); err == nil {
		t.Fatal("text that is not JSON was kept")
	}
}
