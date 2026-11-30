#!/usr/bin/env python3
"""QL-521–523 non-mutating source boundary checks. No secrets or network access."""
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
AUTH = ROOT / "app/src/auth"


class OwnerPortalGuardrails(unittest.TestCase):
    def test_owner_navigation_remains_under_verified_aal2_gate(self):
        root = (ROOT / "app/src/main.tsx").read_text(encoding="utf-8")
        gate = (AUTH / "MasterOwnerSessionGate.tsx").read_text(encoding="utf-8")
        self.assertIn("if (masterRoute) return <MasterOwnerSessionGate />;", root)
        self.assertIn("mfa?.kind==='VERIFIED'", gate)
        self.assertIn("<MasterOperatorEntry", gate)
        self.assertNotIn("<MasterOperatorEntry", root)

    def test_configuration_is_read_only_and_does_not_expose_credential_values(self):
        panel = (AUTH / "Ql523ConfigurationReadiness.tsx").read_text(encoding="utf-8")
        model = (AUTH / "ql523ConfigurationReadiness.ts").read_text(encoding="utf-8")
        self.assertIn("readyForCustomerOperations:false", model)
        self.assertIn("mayReadSecrets:false", model)
        self.assertIn("mayEnableProviders:false", model)
        self.assertIn("mayStartReceiver:false", model)
        self.assertIn("DISCONNECTED / HOLD", model)
        for forbidden in ("process.env", "localStorage.setItem", "fetch(", ".signIn(", "functions.invoke", "service_role", "password="):
            self.assertNotIn(forbidden, panel)
        self.assertNotIn("VITE_SUPABASE_PUBLISHABLE_KEY=", panel)

    def test_role_menu_is_presentation_only(self):
        source = (AUTH / "ql374OwnerEntry.ts").read_text(encoding="utf-8")
        view = (AUTH / "MasterOperatorEntry.tsx").read_text(encoding="utf-8")
        self.assertIn("section.id!=='review'||role==='master'", source)
        self.assertIn("ownerEntrySectionsForRole(ownerRole)", view)
        self.assertIn("section==='review'&&ownerRole==='master'", view)
        self.assertIn("NOT AUTHORIZED", view)
        self.assertNotIn("setRole(", view)


if __name__ == "__main__":
    unittest.main(verbosity=2)
