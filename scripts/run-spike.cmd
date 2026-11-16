@echo off
rem Spike 1 launcher — avoids quoting problems with a path that contains spaces.
cd /d "%~dp0.."
node --env-file=.env spikes\echo\server.mjs
