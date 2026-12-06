---
'lg-luma': patch
---

Open the customized launcher after app-system readiness on boot and after waking
from standby in the opt-in C9 root Home router. Avoid repeated launches on watcher
or subscription restarts, cancel when powering off, and bound startup retries.
