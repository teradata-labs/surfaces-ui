//go:build !linux

package loom

import "os/exec"

// tie does nothing here: only Linux can be asked to stop a child when its parent ends. Elsewhere Loom's
// server is stopped when Studio shuts down in order, and is left running when Studio is killed.
func tie(*exec.Cmd) {}
