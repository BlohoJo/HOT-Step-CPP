# Running on Google Colab

If you have no suitable GPU, [`colab/HOT-Step.ipynb`](../../colab/HOT-Step.ipynb) runs the
Linux release on a Colab GPU and gives you a link to the normal web UI. The free T4 runs ACE-Step 1.5 and YuE2.

[Open in Colab](https://colab.research.google.com/github/scragnog/HOT-Step-CPP/blob/master/colab/HOT-Step.ipynb)

For headless renders on Kaggle, see [Running on Kaggle](kaggle.md).

## Workflow

1. Open the notebook and set **Runtime > Change runtime type** to a GPU.
2. Optional, but recommended: add your tokens as Colab **Secrets** (the key icon in the left sidebar)
   and switch on *Notebook access* for each. The notebook reads `NGROK_AUTHTOKEN` and `HF_TOKEN`
   from there, so no token ever sits in a cell.
3. Run the cells in order. Each one has a small form with its settings, and every cell can be run
   again safely.

| Cell | What it does |
|---|---|
| 1. Install | Downloads the `linux-x64-cuda12.8` archive of the chosen release (`latest` by default, `REINSTALL` forces a fresh copy), checks it against the published `.sha256`, resumes an interrupted download, and falls back to direct URLs when the GitHub API is rate limited. Adds the CUDA 12 runtime and cuBLAS from pip when the Colab image doesn't ship them. Prints the detected GPU (T4 / L4 / A100) with model hints. |
| 2. Google Drive | Optional. Mounts Drive (handles the "Transport endpoint is not connected" stale mount), creates `My Drive/<DRIVE_FOLDER>/` with `models/`, `adapters/`, `library-backup/` and `settings-backup/`, and chooses where models live (`MODEL_STORAGE`, see below). Restores the last backup of your library (songs, database, training data, settings) to the Colab disk when there is none yet this session. No symlinks. |
| 3. Models | Downloads one pack from the app's model registry: `quick-start`, `minimal` or `xl-quality` for ACE-Step 1.5, or a `yue2-*` pack (`yue2-recommended` by default); `none` skips it. `EXTRA_FILE_IDS` adds single registry entries. Every file is verified (`sha256` by default, or `size`), partial files are resumed, and verified files get the app's own sidecar so the Model Manager shows them as complete. The Hugging Face token (`HF_TOKEN` Secret or form field; a fine-grained *read* token is enough) is optional and is also saved for the app's gated downloads. |
| 4. Start and open | Stops any previous server, tunnel and relay; starts the server through `HOT-Step.sh` with the model folders from cell 2; waits for `/api/health`; then opens it with `ngrok` (recommended) or the experimental `colab-iframe`. Tells you when the engine is up but has no models (run cell 3). |
| 5. Status, log and link | Shows health, the current link and the end of the server log; `FOLLOW_LOG` tails it live. |
| 6. Back up | Copies your library (with a consistent snapshot of the database), settings and, with `stage-to-local`, any new models and adapters back to the Drive folder. Run it before the session ends. |

### Where the models live (`MODEL_STORAGE` in cell 2)

- **`drive-direct`** (default): the engine reads models straight from `My Drive/HOT-Step/models` and
  `adapters`. Everything you download, in cell 3 or in the Model Manager, lands on Drive and
  persists by itself. The first load of each model in a session is slower, because Drive is a
  network drive.
- **`stage-to-local`**: models already on Drive are copied to the Colab disk at the start of the
  session (size-checked, skipped when already there), the engine reads the fast local copy, and
  cell 6 copies anything new back to Drive. Needs enough Colab disk for the whole set.

Either way the server's data folder (`/content/HOT-Step-Data`: library database, songs, settings)
stays on the Colab disk, because SQLite doesn't run reliably on Drive. The notebook passes the
model folders with the server's own `ACESTEPCPP_MODELS` / `ACESTEPCPP_ADAPTERS` settings instead of
symlinking into Drive; a symlinked `models/` folder gets picked up by the server's data-folder
migration and moved off Drive.

### Opening the UI (`ACCESS` in cell 4)

- **`ngrok`**: a public https link that opens in any browser. Needs a free
  [authtoken](https://dashboard.ngrok.com/get-started/your-authtoken) in the `NGROK_AUTHTOKEN`
  Secret (or the form field). With a free static domain in `NGROK_DOMAIN` the link stays the same
  every session. The notebook kills stale agents, opens the tunnel before the server starts so the
  server allows that host, checks the link with a real request, and prints a clear message for the
  common failures (invalid token, the one-agent-per-account limit `ERR_NGROK_108`, server not up).
  The first visit shows ngrok's "You are about to visit" page once; click **Visit Site**.
- **`colab-iframe (experimental)`**: shows the UI inside the cell through Colab's own port proxy,
  with no account and no public link. Colab's proxy rewrites the `Host` header, so the notebook runs
  a small relay on port 3002 that forwards to the server with a local `Host`. This path has not
  been tested on Colab by the notebook authors. Opening the proxy URL as a normal tab
  (`https://<port>-...prod.r.colab.dev/`) gives **404** in current browsers; Colab deprecated that
  (`serve_kernel_port_as_window`) because of browser storage partitioning, and Firefox's Total
  Cookie Protection also blocks it. If the iframe stays blank, switch to ngrok.

## Tips and limits

- **Run cell 6 before the session ends.** The library database stays on the Colab disk while you
  work. Anything not backed up is lost when Colab recycles the machine.
- **An ngrok link is public.** Anyone who has it can use your session until it ends.
- **Why no Cloudflare quick tunnel:** quick tunnels
  [don't support Server-Sent Events](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/),
  so the terminal, download progress and the assistant's streamed replies stay empty through one.
- **Use Q8_0 models on a T4.** The T4 has no fast BF16 path, so BF16 files run slowly. The
  language models and DiTs in the cell 3 packs are Q8_0 or smaller, except
  `yue2-full-precision`, which is BF16. An A100 or L4 runs the BF16 packs fine.
- **Add your own adapters** by copying them into `HOT-Step/adapters/` on Drive before you run
  cell 2. Download more models from the [Model Manager](studios/model-manager.md) in the UI;
  with `drive-direct` they land on Drive directly, with `stage-to-local` cell 6 copies them back.
- **Why `cuda12.8` and not `cuda13.1`:** the CUDA 13 build needs a newer NVIDIA driver than
  Colab is guaranteed to have. The CUDA 12 build runs on any Colab GPU.
- **Restart works:** after **Restart** in the sidebar, `HOT-Step.sh` relaunches the server.
  If the page stops responding, run cell 4 again. The link changes unless you use a static ngrok domain.
- **In-app updates through a tunnel** may be refused: the update routes only trust requests whose
  `Origin` matches the server's own host. Install a new release by running cell 1 with the new
  version instead.
- **Bulk downloads and memory.** Cell 4 starts the server with `NODE_OPTIONS=--max-old-space-size=<a quarter of
  the machine's RAM, at most 8192>`. Releases up to v1.6.0 could run out of Node's default ~2 GB heap during a long
  Model Manager session (progress frames queued behind a slow tunnel); newer releases coalesce progress updates and
  respect backpressure, and the larger heap is a safety net for both.
- **MiniMax-Music3** packs are not in the cell 3 list, because they haven't been tried on a
  T4. You can still download them from the Model Manager.

## Related

- [Getting started](getting-started.md)
- [Model files](models.md)
- [Troubleshooting](troubleshooting.md)
