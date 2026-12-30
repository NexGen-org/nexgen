#!/bin/sh
set -eu
cd "$(dirname "$0")/../.contracts/specification"
export PYTHONDONTWRITEBYTECODE=1
python specification/v0.1/domain/fixtures/verify-schema.py
for c in resource intent plan presentation event; do
  python "specification/v0.1/$c/fixtures/verify.py"
done
for script in verify review_regressions typed_gate_probes; do
  python "specification/v0.1/integration/fixtures/$script.py"
done
