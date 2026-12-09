package loom

import (
	"os/exec"
	"syscall"
)

// tie makes the server stop when Studio does, however Studio ends: a window that is killed, or a crash,
// runs no shutdown of its own, and would leave Loom's server behind.
func tie(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{Pdeathsig: syscall.SIGTERM}
}
