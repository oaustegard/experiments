"""Makes headless Chromium's WebGPU use a Colab VM's NVIDIA GPU: registers the Vulkan driver that is already on the
VM (Colab ships its libraries in /usr/lib64-nvidia but no ICD file; the GLX one fails without X, the EGL one works) and installs Playwright's Chromium."""
import json, os, subprocess
def sh(c, t=280):
    r = subprocess.run(c, shell=True, capture_output=True, text=True, timeout=t); print("$", c, "->", r.returncode); print((r.stdout + r.stderr)[-900:], flush=True)
os.makedirs("/etc/vulkan/icd.d", exist_ok=True)
json.dump({"file_format_version": "1.0.0", "ICD": {"library_path": "/usr/lib64-nvidia/libEGL_nvidia.so.0", "api_version": "1.4.312"}}, open("/etc/vulkan/icd.d/nvidia_icd.json", "w"))
sh("ls libvulkan1 2>/dev/null; dpkg -s vulkan-tools >/dev/null 2>&1 || apt-get install -y -q vulkan-tools libvulkan1 libxext6 libx11-6 | tail -1")
sh("LD_LIBRARY_PATH=/usr/lib64-nvidia vulkaninfo --summary 2>&1 | grep -E 'deviceName|driverInfo|ERROR'")
sh("pip install -q playwright && playwright install --with-deps chromium 2>&1 | tail -2")
