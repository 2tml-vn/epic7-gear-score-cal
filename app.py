"""E7 Gear Sheet desktop launcher.

The interface lives in ``web/`` and is rendered inside a native WebView2
window.  State is persisted to a small JSON file under %APPDATA% so the
portable executable remembers the last gear and theme.
"""

import json
import os
import shutil
import sys
import urllib.request
from pathlib import Path

import webview

APP_NAME = "E7 Gear Sheet"
APP_DIR = Path(os.environ.get("APPDATA", str(Path.home()))) / "E7GearSheet"
STATE_FILE = APP_DIR / "state.json"
FRIBBELS_FILENAME = "fribbels_data.json"


def resource_path(*parts: str) -> Path:
    """Resolve a bundled resource in both source and PyInstaller builds."""
    base = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
    return base.joinpath(*parts)


def fribbels_path() -> Path:
    """Path of the Fribbels data file synced by the app.

    Lives next to ``app.py`` when run from source and next to the exe in
    unpacked builds (never inside PyInstaller's temp bundle dir, which is
    read-only and discarded on exit).
    """
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent / FRIBBELS_FILENAME
    return Path(__file__).resolve().parent / FRIBBELS_FILENAME


def _valid_fribbels_data(data) -> bool:
    return (
        isinstance(data, dict)
        and isinstance(data.get("heroes"), list)
        and isinstance(data.get("items"), list)
    )


class Api:
    """Small bridge exposed to JavaScript as window.pywebview.api."""

    def load_state(self):
        try:
            if STATE_FILE.exists():
                return json.loads(STATE_FILE.read_text(encoding="utf-8"))
        except Exception:
            pass
        return {}

    def save_state(self, state):
        try:
            APP_DIR.mkdir(parents=True, exist_ok=True)
            STATE_FILE.write_text(
                json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8"
            )
            return True
        except Exception:
            return False

    def read_fribbels_data(self):
        """Read fribbels_data.json next to the app, without modifying it."""
        path = fribbels_path()
        try:
            if not path.exists():
                return {
                    "ok": False,
                    "path": str(path),
                    "error": (
                        f"{FRIBBELS_FILENAME} not found at {path}. Put your "
                        "Fribbels export there (renamed to fribbels_data.json) "
                        "and try again."
                    ),
                }
            data = json.loads(path.read_text(encoding="utf-8"))
            if not _valid_fribbels_data(data):
                return {
                    "ok": False,
                    "path": str(path),
                    "error": "fribbels_data.json does not look like a Fribbels "
                    "export (expected heroes and items arrays); refusing to sync.",
                }
            return {"ok": True, "path": str(path), "data": data}
        except Exception as exc:  # keep the file untouched on any failure
            return {"ok": False, "path": str(path), "error": str(exc)}

    @staticmethod
    def _fribbels_post(path, body, timeout=10):
        request = urllib.request.Request(
            "http://127.0.0.1:8130" + path,
            data=json.dumps(body).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=timeout) as response:
            text = response.read().decode("utf-8")
        if not text.strip():
            return {}
        try:
            return json.loads(text)
        except Exception:
            return {"raw": text}

    @staticmethod
    def _fribbels_saves_dir():
        """Fribbels' saves folder: settings.ini (JSON) may override the
        default Documents/FribbelsOptimizerSaves path."""
        default = Path.home() / "Documents" / "FribbelsOptimizerSaves"
        try:
            settings_file = default / "settings.ini"
            if settings_file.exists():
                settings = json.loads(settings_file.read_text(encoding="utf-8"))
                override = settings.get("settingDefaultPath")
                if isinstance(override, str) and override.strip():
                    return Path(override)
        except Exception:
            pass
        return default

    def _fribbels_autosave(self, heroes, items):
        """Persist current Fribbels state exactly like its frontend autosave
        (Saves.autoSave): {heroes, items} JSON, written atomically with a
        .bak backup. Returns the autosave path."""
        folder = self._fribbels_saves_dir()
        folder.mkdir(parents=True, exist_ok=True)
        path = folder / "autosave.json"
        tmp = path.with_name(path.name + ".tmp")
        payload = {"heroes": heroes, "items": items}
        tmp.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        written = json.loads(tmp.read_text(encoding="utf-8"))
        if len(written.get("heroes") or []) != len(heroes) or len(written.get("items") or []) != len(items):
            tmp.unlink(missing_ok=True)
            raise ValueError("autosave validation failed; original kept.")
        if path.exists():
            shutil.copy2(path, path.with_name(path.name + ".bak"))
        os.replace(tmp, path)
        return str(path)

    def read_fribbels_live(self):
        """Read heroes/items from the running Fribbels backend (read-only).

        Fribbels computes prio only transiently in its frontend, so what is
        read here are the live inputs prio is derived from: each hero's gear,
        base stats, and saved prio weights. Gear Sheet recomputes prio from
        those. Only get endpoints are called; nothing is written back.
        """
        try:
            heroes_data = self._fribbels_post("/heroes/getAllHeroes", {"useReforgeStats": False}, timeout=5)
            items_data = self._fribbels_post("/items/getAllItems", {}, timeout=5)
            heroes = heroes_data.get("heroes")
            items = items_data.get("items")
            if not isinstance(heroes, list) or not isinstance(items, list):
                return {
                    "ok": False,
                    "error": "Fribbels live backend responded without heroes/items.",
                }
            return {"ok": True, "source": "live", "data": {"heroes": heroes, "items": items}}
        except Exception as exc:
            return {
                "ok": False,
                "error": (
                    "Could not reach the Fribbels live backend at "
                    "127.0.0.1:8130 (" + str(exc) + "). Is Fribbels running?"
                ),
            }

    def sync_fribbels_live(self, item, previous_id=None):
        """Push one synced gear piece into the running Fribbels via its own
        live API (addItems/editItems/deleteItems), with the same semantics
        as the fribbels_data.json file sync: never overwrite or remove gear
        equipped on a hero; a re-sync replaces the previously synced piece.
        Afterwards Fribbels' autosave file is rewritten from live state so
        the piece survives a Fribbels restart. Fribbels itself is not
        modified in any way beyond these API calls and its normal autosave.
        """
        try:
            if not isinstance(item, dict) or not item.get("id"):
                return {"ok": False, "error": "Synced gear has no id; refusing to send."}
            item_id = str(item["id"])
            heroes_data = self._fribbels_post("/heroes/getAllHeroes", {"useReforgeStats": False})
            items_data = self._fribbels_post("/items/getAllItems", {})
            heroes = heroes_data.get("heroes") or []
            items = items_data.get("items") or []
            if not heroes:
                return {
                    "ok": False,
                    "error": "Fribbels is running but has no heroes loaded; load your save in Fribbels first.",
                }
            referenced = set()
            for hero in heroes:
                equipment = hero.get("equipment") or {}
                if isinstance(equipment, dict):
                    for gear in equipment.values():
                        if isinstance(gear, dict) and gear.get("id") is not None:
                            referenced.add(str(gear["id"]))
            by_id = {str(i.get("id")): i for i in items if isinstance(i, dict) and i.get("id") is not None}
            replaced = False
            removed_previous = False
            if item_id in by_id:
                if item_id in referenced:
                    return {"ok": False, "error": "That gear is already equipped on a hero in Fribbels; refusing to overwrite it."}
                self._fribbels_post("/items/editItems", {"items": [item]})
                replaced = True
            else:
                self._fribbels_post("/items/addItems", {"items": [item]})
            # Verify the piece actually landed before touching anything else.
            verify = self._fribbels_post("/items/getItemById", {"id": item_id})
            found = verify.get("item") if isinstance(verify, dict) else None
            if not (isinstance(found, dict) and str(found.get("id")) == item_id):
                if not (isinstance(verify, dict) and str(verify.get("id")) == item_id):
                    return {"ok": False, "error": "Fribbels did not store the synced gear (verification failed)."}
            # Replace-previous semantics, applied only after the new piece is in.
            prev = str(previous_id) if previous_id else None
            if prev and prev != item_id and prev in by_id and prev not in referenced:
                self._fribbels_post("/items/deleteItems", {"ids": [prev]})
                removed_previous = True
            # Persist exactly like Fribbels' frontend autosave.
            warning = None
            autosave_path = None
            try:
                final_heroes = self._fribbels_post("/heroes/getAllHeroes", {"useReforgeStats": False}).get("heroes") or []
                final_items = self._fribbels_post("/items/getAllItems", {}).get("items") or []
                autosave_path = self._fribbels_autosave(final_heroes, final_items)
            except Exception as exc:
                warning = "Gear is in Fribbels now, but its autosave could not be written (" + str(exc) + "). Do any edit inside Fribbels so it saves, or the piece may vanish on Fribbels restart."
            return {
                "ok": True,
                "itemId": item_id,
                "replaced": replaced,
                "removedPrevious": removed_previous,
                "autosave": autosave_path,
                "warning": warning,
            }
        except Exception as exc:
            return {
                "ok": False,
                "error": "Live sync to Fribbels failed (" + str(exc) + "). Is Fribbels running?",
            }

    def write_fribbels_data(self, data):
        """Atomically replace fribbels_data.json with validated contents.

        Writes a temp file first, re-parses it, backs up the current file to
        ``fribbels_data.json.bak``, then replaces the target. The target is
        never opened for writing, so a failure cannot truncate it.
        """
        path = fribbels_path()
        tmp = path.with_name(path.name + ".tmp")
        backup = path.with_name(path.name + ".bak")
        backed_up = False
        try:
            if not _valid_fribbels_data(data):
                return {
                    "ok": False,
                    "path": str(path),
                    "error": "Refusing to write: data is not a Fribbels "
                    "export (expected heroes and items arrays).",
                }
            tmp.write_text(
                json.dumps(data, ensure_ascii=False, separators=(",", ":")),
                encoding="utf-8",
            )
            written = json.loads(tmp.read_text(encoding="utf-8"))
            if not _valid_fribbels_data(written) or (
                len(written["heroes"]) != len(data["heroes"])
                or len(written["items"]) != len(data["items"])
            ):
                tmp.unlink(missing_ok=True)
                return {
                    "ok": False,
                    "path": str(path),
                    "error": "Written file failed validation; original kept.",
                }
            if path.exists():
                shutil.copy2(path, backup)
                backed_up = True
            os.replace(tmp, path)
            return {
                "ok": True,
                "path": str(path),
                "heroes": len(written["heroes"]),
                "items": len(written["items"]),
                "backup": str(backup) if backed_up else None,
            }
        except Exception as exc:
            try:
                tmp.unlink(missing_ok=True)
            except Exception:
                pass
            return {"ok": False, "path": str(path), "error": str(exc)}


def main() -> None:
    index = resource_path("web", "index.html")
    webview.create_window(
        APP_NAME,
        url=str(index),
        js_api=Api(),
        width=1320,
        height=900,
        min_size=(1080, 720),
        background_color="#090c11",
        text_select=True,
    )
    webview.start(debug="--debug" in sys.argv)


if __name__ == "__main__":
    main()
