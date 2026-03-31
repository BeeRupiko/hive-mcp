#!/bin/bash
echo "=== MCP Wrapper Starting ===" >&2
echo "Args: $@" >&2
echo "Env vars:" >&2
env | grep HIVE >&2
echo "=======================" >&2
exec node "$@"