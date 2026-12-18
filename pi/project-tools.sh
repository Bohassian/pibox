# Sourced by every non-interactive bash in the Pi container (BASH_ENV, set in
# docker-compose.yml), including the shell Pi's bash tool runs commands in.
# Puts the project's own toolchains (README, "Project toolchains") first on
# PATH for those commands only. Pi itself, its MCP servers and its subagents
# keep the image's Node: they don't start through bash.
# PIBOX_TOOL_PATH comes from bin/pibox, which only accepts /opt/mise paths.
if [ -n "${PIBOX_TOOL_PATH:-}" ]; then
  case ":$PATH:" in
    *":${PIBOX_TOOL_PATH%%:*}:"*) ;;
    *) PATH="$PIBOX_TOOL_PATH:$PATH"; export PATH ;;
  esac
fi
