"""Ключ Bybit на диске, зашифрованный средствами Windows (DPAPI).

Расшифровать файл может только тот же пользователь Windows. Лежит он в %APPDATA%,
вне папки проекта, поэтому в git не попадает.
"""
import ctypes
import json
import os
from ctypes import wintypes
from pathlib import Path

PATH = Path(os.environ.get("APPDATA", Path.home())) / "TradingTerminal" / "bybit.key"


class _Blob(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("data", ctypes.POINTER(ctypes.c_char))]


def _crypt(function, data):
    buffer = ctypes.create_string_buffer(data, len(data))
    source = _Blob(len(data), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_char)))
    result = _Blob()
    if not getattr(ctypes.windll.crypt32, function)(ctypes.byref(source), None, None, None, None, 0, ctypes.byref(result)):
        raise OSError("Windows не смогла обработать ключ")
    try:
        return ctypes.string_at(result.data, result.size)
    finally:
        ctypes.windll.kernel32.LocalFree(result.data)


def save(key, secret):
    PATH.parent.mkdir(parents=True, exist_ok=True)
    PATH.write_bytes(_crypt("CryptProtectData", json.dumps([key, secret]).encode()))


def load():
    """(key, secret) или None, если ключ не сохранен или не читается."""
    try:
        key, secret = json.loads(_crypt("CryptUnprotectData", PATH.read_bytes()))
        return key, secret
    except (OSError, ValueError, AttributeError):
        return None


def forget():
    PATH.unlink(missing_ok=True)
