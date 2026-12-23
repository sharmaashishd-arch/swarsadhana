#!/usr/bin/env python3
"""Extract single-instrument SF2 banks for Flutter from the FluidR3 GM bank."""
import argparse
import json
import struct
from pathlib import Path


def chunks(data):
    offset = 0
    while offset < len(data):
        tag, size = struct.unpack_from("<4sI", data, offset)
        yield tag, data[offset + 8:offset + 8 + size]
        offset += 8 + size + size % 2


def chunk(tag, data):
    return struct.pack("<4sI", tag, len(data)) + data + (b"\0" if len(data) % 2 else b"")


FORMATS = {
    b"phdr": "<20sHHHIII", b"pbag": "<HH", b"pmod": "<HHhHH",
    b"pgen": "<HH", b"inst": "<20sH", b"ibag": "<HH",
    b"imod": "<HHhHH", b"igen": "<HH", b"shdr": "<20sIIIIIBbHH",
}


def select_voice(tables, pcm, program):
    preset_index = next(i for i, row in enumerate(tables[b"phdr"][:-1])
                        if row[1:3] == (program, 0))
    out = {key: [] for key in tables}
    payload = bytearray()
    instruments, samples = {}, {}

    def sample(index):
        if index in samples:
            return samples[index]
        name, start, end, loop_start, loop_end, rate, pitch, fine, link, kind = tables[b"shdr"][index]
        new_index = samples[index] = len(out[b"shdr"])
        new_start = len(payload) // 2
        payload.extend(pcm[start * 2:end * 2])
        payload.extend(b"\0" * 92)
        out[b"shdr"].append(None)
        new_link = sample(link) if (kind & 15) in (2, 4, 8) else 0
        shift = new_start - start
        out[b"shdr"][new_index] = (
            name, new_start, end + shift, loop_start + shift, loop_end + shift,
            rate, pitch, fine, new_link, kind,
        )
        return new_index

    def copy_bags(prefix, begin, end, reference_operator, remap):
        bags, gens, mods = (prefix + suffix for suffix in (b"bag", b"gen", b"mod"))
        for i in range(begin, end):
            gen, mod = tables[bags][i]
            gen_end, mod_end = tables[bags][i + 1]
            out[bags].append((len(out[gens]), len(out[mods])))
            out[mods].extend(tables[mods][mod:mod_end])
            out[gens].extend(
                (operator, remap(value) if operator == reference_operator else value)
                for operator, value in tables[gens][gen:gen_end]
            )

    def instrument(index):
        if index in instruments:
            return instruments[index]
        new_index = instruments[index] = len(out[b"inst"])
        name, begin = tables[b"inst"][index]
        out[b"inst"].append((name, len(out[b"ibag"])))
        copy_bags(b"i", begin, tables[b"inst"][index + 1][1], 53, sample)
        return new_index

    name, _, _, begin, lib, genre, morphology = tables[b"phdr"][preset_index]
    out[b"phdr"].append((name, 0, 0, 0, lib, genre, morphology))
    copy_bags(b"p", begin, tables[b"phdr"][preset_index + 1][3], 41, instrument)
    out[b"phdr"].append((b"EOP", 0, 0, len(out[b"pbag"]), 0, 0, 0))
    out[b"inst"].append((b"EOI", len(out[b"ibag"])))
    out[b"shdr"].append((b"EOS", 0, 0, 0, 0, 0, 0, 0, 0, 0))
    for prefix in (b"p", b"i"):
        out[prefix + b"bag"].append((len(out[prefix + b"gen"]), len(out[prefix + b"mod"])))
        out[prefix + b"gen"].append((0, 0))
        out[prefix + b"mod"].append((0, 0, 0, 0, 0))
    return payload, out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("bank", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("instrument", nargs="+", help="IDs from the destination catalog")
    args = parser.parse_args()
    catalog = json.loads((args.destination / "instruments.json").read_text())
    voices = {voice["id"]: voice for voice in catalog["instruments"]}
    for name in args.instrument:
        if name not in voices:
            parser.error(f"Unknown instrument: {name}")
    data = args.bank.read_bytes()
    if data[:4] != b"RIFF" or data[8:12] != b"sfbk":
        raise ValueError("Expected a SoundFont 2 file")
    sections = {body[:4]: body[4:] for tag, body in chunks(data[12:]) if tag == b"LIST"}
    table_data = dict(chunks(sections[b"pdta"]))
    tables = {tag: list(struct.iter_unpack(fmt, table_data[tag])) for tag, fmt in FORMATS.items()}
    pcm = dict(chunks(sections[b"sdta"]))[b"smpl"]
    for name in args.instrument:
        voice = voices[name]
        program = int(voice["web_preset"][:3])
        samples, selected = select_voice(tables, pcm, program)
        pdta = b"".join(chunk(tag, b"".join(struct.pack(fmt, *row) for row in selected[tag]))
                        for tag, fmt in FORMATS.items())
        bank = b"sfbk" + chunk(b"LIST", b"INFO" + sections[b"INFO"]) + chunk(
            b"LIST", b"sdta" + chunk(b"smpl", samples)
        ) + chunk(b"LIST", b"pdta" + pdta)
        (args.destination / voice["sf2"]).write_bytes(chunk(b"RIFF", bank))


if __name__ == "__main__":
    main()
