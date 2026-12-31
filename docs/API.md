# Local API v1

GET /health returns `{"ok":true}`. GET /v1/state returns the active driver, station, version, inventory, reservations, route, ranking, receipts, transfers, wait status and event history. GET /v1/replay returns the latest 20 snapshots with multiple eligible choices. Experiments use lab.js on immutable copies without a write endpoint.

POST /v1/action accepts JSON with a fresh Idempotency-Key header and Content-Type application/json. Use role Operator, Driver, Operations or Replay. Include the current driver, station and version from state. Reuse the identical key and request bytes only when retrying the same action. Success returns the complete updated state. Invalid input returns 422, conflicting state 409, expired hold 410 and disabled demo controls 403.

For example, on a newly seeded database the initial state includes

```json
{"version":1,"station":"A","driver":"D17","decision":{"n":4200,"ranked":[{"id":"B2","wh":4332,"slot":"A02"}]}}
```

This excerpt omits other alternatives and fields. Send the following bodies in sequence with distinct keys. Substitute actual versions and hold ID.

```json
{"op":"hold","id":"B2","role":"Operator","version":1,"station":"A","driver":"D17"}
```

The result includes `{"version":2,"hold":{"id":"H2","pack":"B2","until":36120}}`.

```json
{"op":"swap","hold":"H2","scanned":"B2","returned":"R3","role":"Operator","version":2,"station":"A","driver":"D17"}
```

The latest receipt includes `{"id":"S3","driver":"D17","out":"B2","in":"R3","hold":"H2"}`.

| Action | Additional fields | Effect |
|---|---|---|
| lookup, next | id for lookup | Validate active token or advance after receipt |
| trip | m, family, load | Recompute using integer metres, Flex or Specialist, Medium or Heavy |
| hold, swap | As above | Operator-only exchange |
| book | index | Reserve route from decision.options atomically |
| checkin | none | Operator converts the current window |
| wait, cancel | none | Toggle waitlist or release active commitments |
| transfer | id | Operations approves the current suggested pack |
| reset | id | D17, V2, C150 or W1 |
| clock | sec or running | Advance 1–86400 seconds or set real time |
| close, station | id | Toggle station closure or move simulated context |
| freeze, fault | id | Toggle a pack sensor or fault |
| mix | mix | Integer specialist percent |
| timeout, forecast, offlinePack | none | Toggle timeout or forecast, or remove W1 installed pack and charging ETA |

All IDs and roles are synthetic. The active station context is shared across tabs. Clients never submit energy scores or grant clearance.
