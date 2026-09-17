#!/usr/bin/env python
"""
build_ng_precomputed.py: data pipeline for the self-hosted Neuroglancer page
(/thesis/viewer). Turns the local AcRLSD result zarr into static files that a
plain HTTP host (Azure Blob Storage) can serve to Neuroglancer.

Source: view_ds2.zarr (axis order z,y,x, voxel 48x36x36 nm) with
    volumes/raw     uint8   expansion-microscopy image (LICONN ExPID82)
    volumes/gt      uint32  LICONN reference segmentation
    volumes/seg070  uint32  AcRLSD prediction, agglomeration threshold 0.70

Output, one Neuroglancer "precomputed" layer per array, in x,y,z order:
    mip0 [36,36,48] nm and mip1 [72,72,96] nm. mip1 is ALWAYS derived from
    mip0 here (segmentations by striding so ids stay identical across scales,
    raw by 2x2x2 mean). view_ds4.zarr must NOT be used as mip1: its
    segmentations were relabelled independently, ids would change on zoom.
    raw = jpeg, segmentations = compressed_segmentation + gzip.
    mesh/ = neuroglancer_multilod_draco, one LOD, one fragment per segment.
    segment_properties/ = voxel count and volume for every meshed segment.

Why multilod draco and not the legacy mesh format: legacy manifests are named
"<id>:0", and on NTFS a colon silently creates an alternate data stream instead
of a file. Multilod uses "<id>.index" + "<id>". Trap: DracoPy.encode must get
vertices that are ALREADY integers in stored-model units, floats get
re-quantized and the mesh comes out distorted.

A static host cannot mesh on the fly the way the Python LocalVolume server did,
so every segment that should appear in the 3D panel needs a mesh written here.

Low-memory by design (runs on an 8 GB laptop): one layer at a time, volumes are
written in x slabs, meshes are made per segment on a bounding-box crop.

Re-hosting note: raw and gt are LICONN public data, not ours. Check the dataset
licence and cite the paper on the page before uploading.

Needs: cloud-volume, zarr, zmesh, DracoPy, fastremap, scipy, numpy.

Usage:
    python scripts/build_ng_precomputed.py all
    python scripts/build_ng_precomputed.py meshes --layers seg070 --min-voxels 4000
    python scripts/build_ng_precomputed.py verify
"""
from __future__ import annotations
import argparse
import json
import os
import shutil
import time

import numpy as np

SRC_DEFAULT = r"C:\Users\pc\Claude\lsd_view\view_ds2.zarr"
OUT_DEFAULT = r"C:\Users\pc\Claude\lsd_view\web"
PRESETS_TS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "viewer", "presets.ts")

RES_XYZ = (36, 36, 48)  # nm, mip0. The zarr stores (48, 36, 36) in z,y,x order.
CHUNK = (64, 64, 64)
SLAB = 128  # x extent written per step at mip0, a multiple of 2 * CHUNK[0]
JPEG_QUALITY = 85
VQB = 16  # vertex_quantization_bits

LAYERS = {
    "raw": dict(array="volumes/raw", layer_type="image", dtype="uint8", encoding="jpeg"),
    "gt": dict(array="volumes/gt", layer_type="segmentation", dtype="uint32",
               encoding="compressed_segmentation"),
    "seg070": dict(array="volumes/seg070", layer_type="segmentation", dtype="uint32",
                   encoding="compressed_segmentation"),
}
SEG_LAYERS = [k for k, v in LAYERS.items() if v["layer_type"] == "segmentation"]


def log(*a):
    print(*a, flush=True)


def file_url(path: str) -> str:
    return "file://" + os.path.abspath(path).replace("\\", "/")


def open_src(src: str, layer: str):
    import zarr
    return zarr.open(src, "r")[LAYERS[layer]["array"]]


def dir_size(path: str) -> tuple[int, int]:
    total = n = 0
    for root, _, files in os.walk(path):
        for f in files:
            total += os.path.getsize(os.path.join(root, f))
            n += 1
    return total, n


# ---------------------------------------------------------------- volumes

def down_raw(a: np.ndarray) -> np.ndarray:
    """2x2x2 mean of an x,y,z uint8 block (all extents even)."""
    x, y, z = a.shape
    m = a.reshape(x // 2, 2, y // 2, 2, z // 2, 2).astype(np.uint16).sum(axis=(1, 3, 5))
    return ((m + 4) // 8).astype(np.uint8)


def down_seg(a: np.ndarray) -> np.ndarray:
    """Stride, never average: ids must stay identical across scales."""
    return a[::2, ::2, ::2]


def write_volume(src: str, stage: str, layer: str):
    from cloudvolume import CloudVolume
    spec = LAYERS[layer]
    arr = open_src(src, layer)
    nz, ny, nx = arr.shape
    assert nx % 2 == 0 and ny % 2 == 0 and nz % 2 == 0, arr.shape
    is_seg = spec["layer_type"] == "segmentation"
    path = os.path.join(stage, layer)
    if os.path.isdir(path):
        for entry in os.listdir(path):  # keep mesh/ and segment_properties/
            if entry not in ("mesh", "segment_properties"):
                p = os.path.join(path, entry)
                shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)

    info = CloudVolume.create_new_info(
        num_channels=1, layer_type=spec["layer_type"], data_type=spec["dtype"],
        encoding=spec["encoding"], resolution=list(RES_XYZ), voxel_offset=[0, 0, 0],
        chunk_size=list(CHUNK), volume_size=[nx, ny, nz],
        mesh="mesh" if is_seg else None,
        compressed_segmentation_block_size=(8, 8, 8),
        encoding_level=None if is_seg else JPEG_QUALITY,
    )
    if is_seg:
        info["segment_properties"] = "segment_properties"
    compress = "gzip" if is_seg else False  # jpeg is already compressed
    kw = dict(compress=compress, progress=False, parallel=1, non_aligned_writes=False)
    cv0 = CloudVolume(file_url(path), info=info, mip=0, **kw)
    cv0.commit_info()
    cv0.meta.add_scale((2, 2, 2), chunk_size=list(CHUNK),
                       encoding_level=None if is_seg else JPEG_QUALITY)
    cv0.commit_info()
    cv1 = CloudVolume(file_url(path), mip=1, **kw)

    t = time.time()
    for x0 in range(0, nx, SLAB):
        x1 = min(x0 + SLAB, nx)
        slab = np.ascontiguousarray(np.asarray(arr[:, :, x0:x1]).transpose(2, 1, 0))
        cv0[x0:x1, :, :] = slab[..., None]
        small = down_seg(slab) if is_seg else down_raw(slab)
        cv1[x0 // 2:x1 // 2, :, :] = np.ascontiguousarray(small)[..., None]
        log(f"  {layer}: x {x0}-{x1} / {nx}  ({time.time() - t:.0f}s)")
    size, n = dir_size(path)
    log(f"  {layer}: volume done, {n} files, {size / 1e6:.1f} MB")


# ---------------------------------------------------------------- meshes

def segment_table(seg_zyx: np.ndarray):
    """ids (descending by size), voxel counts, bounding-box slices per id."""
    import fastremap
    from scipy import ndimage
    ids, counts = fastremap.unique(seg_zyx, return_counts=True)
    keep = ids != 0
    ids, counts = ids[keep], counts[keep]
    order = np.argsort(-counts.astype(np.int64), kind="stable")
    assert int(ids.max()) < 2 ** 31
    boxes = ndimage.find_objects(seg_zyx.view(np.int32))  # view, not a 366 MB copy
    return ids[order], counts[order], boxes


def mesh_one(seg_zyx: np.ndarray, sid: int, box, reduction: int, max_error: float):
    """Mesh one segment on its padded bounding box. Returns xyz vertices in nm
    (global frame, voxel i spans [i, i+1] * res as Neuroglancer expects) and faces."""
    import zmesh
    res_zyx = np.array(RES_XYZ[::-1], dtype=np.float32)
    lo = [max(s.start - 1, 0) for s in box]
    hi = [min(s.stop + 1, n) for s, n in zip(box, seg_zyx.shape)]
    crop = (seg_zyx[lo[0]:hi[0], lo[1]:hi[1], lo[2]:hi[2]] == sid).astype(np.uint8)
    mesher = zmesh.Mesher(tuple(float(r) for r in res_zyx))
    mesher.mesh(crop, close=True)
    mesh = mesher.get(1, normals=False, reduction_factor=reduction,
                      max_error=max_error, voxel_centered=True)
    mesher.clear()
    # zmesh close=True pads the input by one voxel and leaves that voxel in the
    # vertex coordinates (checked on a test cube: voxels 5..7 come out as [6, 9]
    # with voxel_centered=True). Take it out again, or every mesh sits one voxel
    # off the cross-sections.
    v = np.asarray(mesh.vertices, dtype=np.float32) + (np.array(lo, np.float32) - 1) * res_zyx
    f = np.asarray(mesh.faces, dtype=np.uint32)
    # z,y,x -> x,y,z is a reflection, so flip the winding to keep normals outward.
    return np.ascontiguousarray(v[:, ::-1]), np.ascontiguousarray(f[:, ::-1])


def write_multilod(mesh_dir: str, sid: int, verts: np.ndarray, faces: np.ndarray) -> int:
    import DracoPy
    from cloudvolume.datasource.precomputed.mesh.multilod import (
        MultiLevelPrecomputedMeshManifest, to_stored_model_space)
    origin = np.floor(verts.min(axis=0)).astype(np.float32)
    # cubic chunk keeps the quantization isotropic
    extent = float(max((verts.max(axis=0) - origin).max(), 1.0))
    man = MultiLevelPrecomputedMeshManifest(
        segment_id=sid, chunk_shape=np.full(3, extent, np.float32), grid_origin=origin,
        num_lods=1, lod_scales=np.array([1], np.float32),
        vertex_offsets=np.zeros((1, 3), np.float32), num_fragments_per_lod=[1],
        fragment_positions=[[[0, 0, 0]]], fragment_offsets=[0])
    q = to_stored_model_space(verts.copy(), man, lod=0, vertex_quantization_bits=VQB, frag=0)
    assert np.issubdtype(q.dtype, np.integer), "draco needs pre-quantized integer vertices"
    blob = DracoPy.encode(q, faces, quantization_bits=VQB, compression_level=7)
    man.fragment_offsets = [len(blob)]
    with open(os.path.join(mesh_dir, str(sid)), "wb") as fh:
        fh.write(blob)
    # the index goes last and atomically: its presence marks the pair complete,
    # which is what resuming runs and parallel shard workers test for
    tmp = os.path.join(mesh_dir, f".{sid}.index.{os.getpid()}.tmp")
    with open(tmp, "wb") as fh:
        fh.write(man.to_binary())
    try:
        os.replace(tmp, os.path.join(mesh_dir, f"{sid}.index"))
    except PermissionError:
        # Windows: another worker is writing the same segment right now. Its
        # output is identical, so keep theirs.
        os.remove(tmp)
    return len(blob)


def load_shared(src: str, stage: str, layer: str) -> np.ndarray:
    """Layer as a read-only memmap of an .npy cache, so parallel shard workers
    share one copy through the OS page cache instead of 366 MB each."""
    cache = os.path.join(stage, f"_cache_{layer}.npy")
    if not os.path.exists(cache):
        tmp = cache + f".{os.getpid()}.tmp.npy"
        np.save(tmp, np.asarray(open_src(src, layer)))
        os.replace(tmp, cache)
    return np.load(cache, mmap_mode="r")


def build_meshes(src: str, stage: str, layer: str, min_voxels: int, cap: int,
                 reduction: int, max_error: float, shard: tuple[int, int] = (0, 1)):
    """shard=(i, n): this worker meshes every n-th selected segment, offset i.
    Run n workers, then once more unsharded (instant, everything exists) to write
    segment_properties and the stats sidecar."""
    seg = load_shared(src, stage, layer)
    ids, counts, boxes = segment_table(seg)
    sel = [(int(i), int(c)) for i, c in zip(ids, counts) if c >= min_voxels][:cap]
    covered = sum(c for _, c in sel) / max(int(counts.sum()), 1)
    log(f"  {layer}: {len(ids)} ids, meshing {len(sel)} (>= {min_voxels} voxels), "
        f"{covered:.1%} of labelled volume")

    mesh_dir = os.path.join(stage, layer, "mesh")
    os.makedirs(mesh_dir, exist_ok=True)
    with open(os.path.join(mesh_dir, "info"), "w") as fh:
        json.dump({"@type": "neuroglancer_multilod_draco", "vertex_quantization_bits": VQB,
                   "transform": [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0],
                   "lod_scale_multiplier": 1}, fh)

    t, total, done, stats = time.time(), 0, [], {}
    for n, (sid, c) in enumerate(sel):
        if n % shard[1] != shard[0]:
            continue
        box = boxes[sid - 1]
        index_path = os.path.join(mesh_dir, f"{sid}.index")
        if not (os.path.exists(index_path) and os.path.exists(os.path.join(mesh_dir, str(sid)))):
            v, f = mesh_one(seg, sid, box, reduction, max_error)
            if len(f) == 0:
                continue
            write_multilod(mesh_dir, sid, v, f)
        total += os.path.getsize(os.path.join(mesh_dir, str(sid)))
        done.append((sid, c))
        stats[str(sid)] = dict(voxels=c, box_zyx=[[s.start, s.stop] for s in box])
        if len(done) % 100 == 0:
            log(f"    {n + 1}/{len(sel)}  {total / 1e6:.1f} MB  ({time.time() - t:.0f}s)")

    if shard[1] > 1:
        log(f"  {layer}: shard {shard[0]}/{shard[1]} done, {len(done)} meshes. "
            f"Run `meshes` once unsharded to write segment_properties.")
        return
    write_segment_properties(os.path.join(stage, layer, "segment_properties"), done)
    with open(os.path.join(stage, f"{layer}_stats.json"), "w") as fh:
        json.dump(stats, fh)
    log(f"  {layer}: {len(done)} meshes, {total / 1e6:.1f} MB")


def write_segment_properties(path: str, id_counts):
    os.makedirs(path, exist_ok=True)
    vox_um3 = float(np.prod(RES_XYZ)) / 1e9
    info = {"@type": "neuroglancer_segment_properties", "inline": {
        "ids": [str(i) for i, _ in id_counts],
        "properties": [
            {"id": "voxels", "type": "number", "data_type": "uint32",
             "description": "size in voxels at 36x36x48 nm",
             "values": [int(c) for _, c in id_counts]},
            {"id": "volume_um3", "type": "number", "data_type": "float32",
             "description": "volume in cubic micrometres at the dataset voxel size",
             "values": [round(c * vox_um3, 4) for _, c in id_counts]},
        ]}}
    with open(os.path.join(path, "info"), "w") as fh:
        json.dump(info, fh)


# ---------------------------------------------------------------- presets

def make_presets(src: str, stage: str, top: int, min_voxels: int, presets_ts: str | None = None):
    """Segment lists and positions for the React page (viewer/ngState.ts)."""
    import fastremap
    stats = {}
    for layer in SEG_LAYERS:
        with open(os.path.join(stage, f"{layer}_stats.json")) as fh:
            stats[layer] = json.load(fh)
    by_size = {k: sorted(v, key=lambda i: -v[i]["voxels"]) for k, v in stats.items()}
    gt, seg = open_src(src, "gt"), open_src(src, "seg070")
    res_zyx = np.array(RES_XYZ[::-1], dtype=np.float64)

    # split example: an elongated mid-size reference neurite that the prediction
    # cuts into several pieces (same heuristic as lsd_view/sorunlu.py, ds2 sizes)
    cands = []
    for sid, st in stats["gt"].items():
        if 6400 <= st["voxels"] <= 64000:
            ext = np.array([b - a for a, b in st["box_zyx"]]) * res_zyx
            cands.append((ext.max() / (st["voxels"] * res_zyx.prod()) ** (1 / 3), sid))
    cands.sort(reverse=True)
    best = None
    for elong, sid in cands[:60]:
        st = stats["gt"][sid]
        sl = tuple(slice(a, b) for a, b in st["box_zyx"])
        g = np.asarray(gt[sl]) == int(sid)
        pieces, n = fastremap.unique(np.asarray(seg[sl])[g], return_counts=True)
        parts = [(int(p), int(c)) for p, c in zip(pieces, n)
                 if p != 0 and c >= 0.04 * st["voxels"] and str(int(p)) in stats["seg070"]]
        if 3 <= len(parts) <= 8:
            zyx = np.argwhere(g)
            centre = zyx[np.abs(zyx - zyx.mean(0)).sum(1).argmin()] + [a for a, _ in st["box_zyx"]]
            best = dict(gt=sid, elongation=round(float(elong), 1),
                        pieces=[str(p) for p, _ in sorted(parts, key=lambda t: -t[1])],
                        position_xyz=[int(centre[2]), int(centre[1]), int(centre[0])])
            break

    shape = gt.shape
    out = dict(
        volume_size_xyz=[shape[2], shape[1], shape[0]], resolution_xyz_nm=list(RES_XYZ),
        center_xyz=[shape[2] // 2, shape[1] // 2, shape[0] // 2],
        top_gt=by_size["gt"][:top], top_seg070=by_size["seg070"][:top],
        giant_gt=by_size["gt"][:3], split_example=best,
        n_meshed=dict(gt=len(stats["gt"]), seg070=len(stats["seg070"])),
        min_voxels=min_voxels)
    path = os.path.join(stage, "presets.json")
    with open(path, "w") as fh:
        json.dump(out, fh, indent=1)
    log(f"  presets -> {path}")
    if presets_ts:
        with open(presets_ts, "w", encoding="utf-8", newline="\n") as fh:
            fh.write("// Generated by scripts/build_ng_precomputed.py presets. Do not edit by hand.\n")
            fh.write("export const PRESETS = " + json.dumps(out, indent=2) + " as const;\n")
        log(f"  presets -> {presets_ts}")
    log(json.dumps(out, indent=1))


# ---------------------------------------------------------------- pack

def pack_for_upload(stage: str, upload: str):
    """CloudFiles appends .gz locally; an HTTP host needs the bare name plus a
    Content-Encoding header. Split into two trees so each is one upload-batch."""
    shutil.rmtree(upload, ignore_errors=True)
    n_gz = n_plain = 0
    for root, _, files in os.walk(stage):
        rel = os.path.relpath(root, stage)
        if rel == ".":
            continue  # top-level json sidecars stay local
        for f in files:
            if f.startswith("."):
                continue  # leftover temp file of an interrupted mesh write
            srcp = os.path.join(root, f)
            if f.endswith(".gz"):
                dst = os.path.join(upload, "gz", rel, f[:-3]); n_gz += 1
            else:
                dst = os.path.join(upload, "plain", rel, f); n_plain += 1
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copyfile(srcp, dst)
    for sub in ("gz", "plain"):
        size, n = dir_size(os.path.join(upload, sub))
        log(f"  upload/{sub}: {n} files, {size / 1e6:.1f} MB")


# ---------------------------------------------------------------- verify

def verify(src: str, stage: str):
    from cloudvolume import CloudVolume
    ok = True
    for layer, spec in LAYERS.items():
        arr = open_src(src, layer)
        nz, ny, nx = arr.shape
        is_seg = spec["layer_type"] == "segmentation"
        path = os.path.join(stage, layer)
        cv0 = CloudVolume(file_url(path), mip=0, progress=False)
        cv1 = CloudVolume(file_url(path), mip=1, progress=False)
        assert list(cv0.resolution) == list(RES_XYZ), cv0.resolution
        assert list(cv0.volume_size) == [nx, ny, nz], cv0.volume_size
        worst, layer_ok = 0.0, True
        for x0 in (0, (nx // 2) // SLAB * SLAB, nx - SLAB):
            ref = np.asarray(arr[:, :, x0:x0 + SLAB]).transpose(2, 1, 0)
            got0 = np.asarray(cv0[x0:x0 + SLAB, :, :])[..., 0]
            got1 = np.asarray(cv1[x0 // 2:(x0 + SLAB) // 2, :, :])[..., 0]
            if is_seg:
                good = np.array_equal(got0, ref) and np.array_equal(got1, down_seg(ref))
            else:
                err = max(np.abs(got0.astype(int) - ref).mean(),
                          np.abs(got1.astype(int) - down_raw(np.ascontiguousarray(ref))).mean())
                worst, good = max(worst, err), err < 6
            layer_ok &= bool(good)
        ok &= layer_ok
        note = "exact" if is_seg else f"mean abs jpeg error {worst:.2f}"
        log(f"  {layer}: mip0 + mip1 {'OK' if layer_ok else 'MISMATCH'} ({note})")

        if is_seg:
            with open(os.path.join(stage, f"{layer}_stats.json")) as fh:
                stats = json.load(fh)
            sids = list(stats)
            for sid in [sids[0], sids[len(sids) // 3], sids[len(sids) // 2], sids[-2], sids[-1]]:
                m = cv0.mesh.get(int(sid))[int(sid)]
                v = np.asarray(m.vertices)
                box = np.array(stats[sid]["box_zyx"])[::-1]  # -> x,y,z
                lo, hi = box[:, 0] * RES_XYZ, box[:, 1] * RES_XYZ
                # voxel-edge convention: mesh bbox ~ voxel bbox. A full voxel off means the
                # zmesh close=True padding crept back in (see mesh_one).
                dev = max((np.abs(v.min(0) - lo) / RES_XYZ).max(),
                          (np.abs(v.max(0) - hi) / RES_XYZ).max())
                good = dev <= 0.9
                ok &= bool(good)
                log(f"    mesh {sid}: {len(v)} verts, {len(m.faces)} faces, "
                    f"bbox deviation {dev:.2f} voxel {'OK' if good else 'OFF'}")
    for name in sorted(os.listdir(stage)):
        p = os.path.join(stage, name)
        if os.path.isdir(p):
            size, n = dir_size(p)
            log(f"  {name}: {n} files, {size / 1e6:.1f} MB")
    log("VERIFY:", "PASSED" if ok else "FAILED")
    return ok


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("stage", choices=["volumes", "meshes", "presets", "pack", "verify", "all"])
    ap.add_argument("--src", default=SRC_DEFAULT)
    ap.add_argument("--out", default=OUT_DEFAULT)
    ap.add_argument("--layers", nargs="+", default=list(LAYERS), choices=list(LAYERS))
    ap.add_argument("--min-voxels", type=int, default=4000)
    ap.add_argument("--cap", type=int, default=3000)
    ap.add_argument("--reduction", type=int, default=100)
    ap.add_argument("--max-error", type=float, default=40.0, help="nm")
    ap.add_argument("--top", type=int, default=25)
    ap.add_argument("--shard", default="0/1", help="meshes only: I/N, run N parallel workers")
    a = ap.parse_args()

    shard_i, shard_n = a.shard.split("/")
    stage, upload = os.path.join(a.out, "stage"), os.path.join(a.out, "upload")
    os.makedirs(stage, exist_ok=True)
    run = lambda s: a.stage in (s, "all")
    if run("volumes"):
        for layer in a.layers:
            write_volume(a.src, stage, layer)
    if run("meshes"):
        for layer in a.layers:
            if layer in SEG_LAYERS:
                build_meshes(a.src, stage, layer, a.min_voxels, a.cap, a.reduction,
                             a.max_error, (int(shard_i), int(shard_n)))
    if run("presets"):
        make_presets(a.src, stage, a.top, a.min_voxels, PRESETS_TS)
    if run("pack"):
        pack_for_upload(stage, upload)
    if run("verify"):
        raise SystemExit(0 if verify(a.src, stage) else 1)


if __name__ == "__main__":
    main()
