package loom

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"

	"github.com/teradata-labs/loom-studio/internal/workflow"
)

// Client gives a workflow's agent steps to Studio's agent on a Loom server,
// over its HTTP gateway.
type Client struct {
	// BaseURL is the gateway, e.g. http://127.0.0.1:5006.
	BaseURL string
	// AgentID is the id Loom gave Studio's agent.
	AgentID string
	// Model is what to say did the work, when it is known.
	Model string
	// TimeoutSeconds is how long one step may take; 0 means 600.
	TimeoutSeconds int
	HTTP           *http.Client
}

func (c *Client) post(ctx context.Context, path string, body, into any) error {
	raw, err := json.Marshal(body)
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(c.BaseURL, "/")+path, bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	client := c.HTTP
	if client == nil {
		client = http.DefaultClient
	}
	res, err := client.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return errors.New("the agent's server did not answer")
	}
	defer res.Body.Close()
	answer, _ := io.ReadAll(io.LimitReader(res.Body, 4<<20))
	if res.StatusCode != http.StatusOK {
		var problem struct {
			Message string `json:"message"`
		}
		_ = json.Unmarshal(answer, &problem)
		if problem.Message == "" {
			problem.Message = res.Status
		}
		return fmt.Errorf("the agent could not do this: %s", problem.Message)
	}
	return json.Unmarshal(answer, into)
}

// Do starts a session of its own for the step, so that the session holds
// this step's tool calls and nothing else, and waits for the agent to finish.
func (c *Client) Do(ctx context.Context, projectID, instructions string) (workflow.Result, error) {
	by := "Loom"
	if c.Model != "" {
		by += " · " + c.Model
	}
	out := workflow.Result{By: by}
	var session struct {
		ID        string `json:"id"`
		SessionID string `json:"sessionId"`
	}
	if err := c.post(ctx, "/v1/sessions", map[string]any{"name": "Loom Studio workflow step: " + projectID, "agent_id": c.AgentID}, &session); err != nil {
		return out, err
	}
	out.Session = session.ID
	if out.Session == "" {
		out.Session = session.SessionID
	}
	timeout := c.TimeoutSeconds
	if timeout == 0 {
		timeout = 600
	}
	var answer struct {
		Text string `json:"text"`
	}
	query := "Project: " + projectID + "\n\nThis is a step of the project's workflow, not a conversation: nobody will answer a question. Do exactly this, then say in one or two sentences what you did.\n\n" + instructions
	if err := c.post(ctx, "/v1/weave", map[string]any{"query": query, "session_id": out.Session, "agent_id": c.AgentID, "timeout_seconds": timeout}, &answer); err != nil {
		return out, err
	}
	out.Text = answer.Text
	return out, nil
}
