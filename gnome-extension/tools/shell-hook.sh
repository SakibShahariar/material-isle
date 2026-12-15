# shellcheck shell=bash
# Material Isle shell hook for bash (5+) and zsh.
#
# Reports commands that run longer than the threshold to the extension over D-Bus, so the
# island can show a spinner and a success/failure flash. Only the command line, exit code
# and duration are sent; output is never read. Short commands cause no D-Bus calls at all.
#
# Install: add this line to ~/.bashrc or ~/.zshrc (adjust the path):
#   source ~/.local/share/gnome-shell/extensions/material-isle@sakib.dev/tools/shell-hook.sh
#
# Threshold: the extension's "Task alert threshold" preference, read once when the shell
# starts. Override with MI_TASK_THRESHOLD=<seconds> before sourcing. Disable with MI_DISABLE=1.
#
# Needs "Answer prompts" and "Allow password prompts" on in the preferences. With either off,
# the island not running, or "Answer in terminal" clicked, the helper asks in the terminal.

[ -n "${MI_DISABLE:-}" ] && return 0
# Only interactive shells with gdbus available; anything else is left untouched, silently.
case $- in *i*) ;; *) return 0 ;; esac
command -v gdbus >/dev/null 2>&1 || return 0
# Don't install twice when a shell re-sources its rc file.
[ -n "${__mi_loaded:-}" ] && return 0
__mi_loaded=1

__mi_dir=$(cd "$(dirname "${BASH_SOURCE[0]:-${(%):-%x}}")" 2>/dev/null && pwd)

if [ -z "${MI_TASK_THRESHOLD:-}" ]; then
    MI_TASK_THRESHOLD=$(gsettings --schemadir "$__mi_dir/../schemas" get \
        org.gnome.shell.extensions.material-isle task-threshold-sec 2>/dev/null)
    MI_TASK_THRESHOLD=${MI_TASK_THRESHOLD##* }
fi
case $MI_TASK_THRESHOLD in ''|*[!0-9]*) MI_TASK_THRESHOLD=10 ;; esac

__mi_n=0
__mi_id=
__mi_t0=
__mi_cmd=
__mi_sleeper=

# GVariant text for a string, so gdbus never re-interprets quotes in the command line.
__mi_gv() {
    local s=${1//\\/\\\\}
    s=${s//\'/\\\'}
    REPLY="'${s}'"
}

# `--` stops gdbus reading a negative exit code (e.g. -1) as an option.
__mi_call() {
    gdbus call --session --timeout 2 \
        --dest io.github.sakib.MaterialIsle \
        --object-path /io/github/sakib/MaterialIsle/Tasks \
        --method "io.github.sakib.MaterialIsle.Tasks.$1" -- "${@:2}" >/dev/null 2>&1
}

__mi_watch() {
    while kill -0 $$ 2>/dev/null; do sleep 5; done
    __mi_call Finish "$1" -1 0
}

__mi_begin() {
    __mi_n=$((__mi_n + 1))
    __mi_id="$$-$__mi_n"
    __mi_now_us; __mi_t0=$REPLY
    __mi_gv "${1:0:200}"; __mi_cmd=$REPLY
    # The sleeper only talks to D-Bus if the command is still running after the threshold
    # (precmd kills it otherwise). It also skips Start if the shell itself is gone, and after
    # Start keeps watching the shell: if the terminal is closed mid-command, a zero-length
    # Finish clears the task instead of leaving a spinner forever. ($$ is the shell's pid.)
    __mi_spawn "sleep $MI_TASK_THRESHOLD && kill -0 \$\$ && __mi_call Start '$__mi_id' \"\$__mi_cmd\" && __mi_watch '$__mi_id'"
    __mi_sleeper=$REPLY
}

__mi_end() {
    local code=$1
    [ -z "$__mi_id" ] && return 0
    [ -n "$__mi_sleeper" ] && kill "$__mi_sleeper" 2>/dev/null
    __mi_now_us
    local us=$((REPLY - __mi_t0))
    if [ "$us" -ge $((MI_TASK_THRESHOLD * 1000000)) ]; then
        local sec=$((us / 1000000)).$(printf '%06d' $((us % 1000000)))
        # Start again first: harmless if the sleeper already sent it, needed if it was killed
        # mid-call. Both go in one background job so they arrive in order.
        __mi_spawn "__mi_call Start '$__mi_id' \"\$__mi_cmd\"; __mi_call Finish '$__mi_id' $code $sec"
    fi
    __mi_id=
    __mi_sleeper=
}

if [ -n "${ZSH_VERSION:-}" ]; then
    zmodload zsh/datetime 2>/dev/null || return 0
    __mi_now_us() { local -i us; (( us = EPOCHREALTIME * 1000000 )); REPLY=$us; }
    __mi_spawn() {
        # &! = background and disown: no job notices in the user's terminal.
        ( eval "$1" ) >/dev/null 2>&1 &!
        REPLY=$!
    }
    __mi_preexec() { __mi_begin "$1"; }
    __mi_precmd() { __mi_end $?; }
    autoload -Uz add-zsh-hook
    add-zsh-hook preexec __mi_preexec
    add-zsh-hook precmd __mi_precmd
elif [ -n "${BASH_VERSION:-}" ] && [ "${BASH_VERSINFO[0]}" -ge 5 ]; then
    # Leave an existing DEBUG trap (e.g. bash-preexec) alone rather than break it.
    if [ -n "$(trap -p DEBUG)" ]; then
        return 0
    fi
    __mi_now_us() { REPLY=${EPOCHREALTIME//[!0-9]/}; }
    __mi_spawn() {
        # Started from a command substitution, the job isn't one of the interactive shell's,
        # so no "[1] 1234" notices; $! comes back on stdout.
        REPLY=$( { ( eval "$1" ) >/dev/null 2>&1 & } ; echo $! )
    }
    __mi_armed=
    # Commands run from PROMPT_COMMAND are never the user's, whatever order other tools
    # (oh-my-posh, Ghostty, zoxide, ...) left them in: Ghostty adds its own after ours, which
    # used to start a task for the previous command while the prompt sat idle.
    __mi_from_prompt() {
        local IFS=$';\n' pc
        for pc in ${PROMPT_COMMAND[*]}; do
            pc=${pc#"${pc%%[![:space:]]*}"}
            pc=${pc%"${pc##*[![:space:]]}"}
            [[ -n $pc && $pc == "$BASH_COMMAND" ]] && return 0
        done
        return 1
    }
    __mi_hist=
    __mi_debug() {
        [ -z "$__mi_armed" ] && return 0
        __mi_from_prompt && return 0
        __mi_armed=
        local h n
        h=$(HISTTIMEFORMAT='' builtin history 1)
        if [[ $h =~ ^\ *([0-9]+)\*?\ +(.*)$ ]]; then n=${BASH_REMATCH[1]}; h=${BASH_REMATCH[2]}; fi
        # Not added to history (leading space, ignoredups): name it by what actually runs.
        if [[ -z $n || $n == "$__mi_hist" ]]; then h=$BASH_COMMAND; fi
        __mi_hist=$n
        __mi_begin "$h"
    }
    __mi_precmd() { __mi_end $?; }
    __mi_arm() { __mi_armed=1; }
    trap '__mi_debug' DEBUG
    if [[ "$(declare -p PROMPT_COMMAND 2>/dev/null)" == "declare -a"* ]]; then
        PROMPT_COMMAND=(__mi_precmd "${PROMPT_COMMAND[@]}" __mi_arm)
    else
        PROMPT_COMMAND="__mi_precmd${PROMPT_COMMAND:+; $PROMPT_COMMAND}; __mi_arm"
    fi
fi
