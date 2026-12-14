import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const PRESET_PARAMETERS = {
    custom: {
        sampling_mode: "preset_optimized",
        num_ctx:8192,
        num_predict: 4096,
        temperature: 0.7,
        top_k: 20,
        top_p: 0.95,
        min_p: 0.0,
        repeat_penalty: 1.0,
        presence_penalty: 1.5,
        seed: -1,
        thinking: true,
        strip_thinking: true,
        keep_alive: "5m",
        timeout_seconds: 120,
    },
    dolphin_mistral_nemo_12b: {
        sampling_mode: "preset_optimized",
        num_ctx:8192,
        num_predict: 4096,
        temperature: 0.4,
        top_k: 40,
        top_p: 0.95,
        min_p: 0.0,
        repeat_penalty: 1.0,
        presence_penalty: 0.3,
        seed: -1,
        thinking: false,
        strip_thinking: false,
        keep_alive: "15m",
        timeout_seconds: 180,
    },
    gpt_oss_20b: {
        sampling_mode: "preset_optimized",
        num_ctx:8192,
        num_predict: 4096,
        temperature: 0.5,
        top_k: 40,
        top_p: 1,
        min_p: 0.0,
        repeat_penalty: 1.1,
        presence_penalty: 0.1,
        seed: -1,
        thinking: false,
        strip_thinking: false,
        keep_alive: "15m",
        timeout_seconds: 180,
    },
    image_to_prompt: {
        sampling_mode: "preset_optimized",
        num_ctx:8192,
        num_predict: 4096,
        temperature: 0.25,
        top_k: 20,
        top_p: 0.9,
        min_p: 0.0,
        repeat_penalty: 1.05,
        presence_penalty: 0.2,
        seed: -1,
        thinking: true,
        strip_thinking: true,
        keep_alive: "15m",
        timeout_seconds: 300,
    },
    enhance_prompt_polish: {
        sampling_mode: "preset_optimized",
        num_ctx:8192,
        num_predict: 4096,
        temperature: 0.35,
        top_k: 40,
        top_p: 0.9,
        min_p: 0.0,
        repeat_penalty: 1.05,
        presence_penalty: 0.25,
        seed: -1,
        thinking: true,
        strip_thinking: true,
        keep_alive: "10m",
        timeout_seconds: 300,
    },
    enhance_prompt_creative: {
        sampling_mode: "preset_optimized",
        num_ctx:8192,
        num_predict: 4096,
        temperature: 0.85,
        top_k: 80,
        top_p: 0.95,
        min_p: 0.03,
        repeat_penalty: 1.08,
        presence_penalty: 0.6,
        seed: -1,
        thinking: true,
        strip_thinking: true,
        keep_alive: "10m",
        timeout_seconds: 300,
    },
};

function widgetByName(node, name) {
    return node.widgets?.find((widget) => widget.name === name);
}

function setWidgetValue(node, name, value) {
    const widget = widgetByName(node, name);
    if (!widget) {
        return;
    }
    widget.value = value;
}

function applyPresetParameters(node, preset) {
    const profile = PRESET_PARAMETERS[preset] ?? PRESET_PARAMETERS.custom;
    for (const [name, value] of Object.entries(profile)) {
        setWidgetValue(node, name, value);
    }
    node.graph?.setDirtyCanvas?.(true, true);
}

function chainWidgetCallback(widget, callback) {
    if (!widget) {
        return;
    }
    const originalCallback = widget.callback;
    widget.callback = function () {
        const result = originalCallback?.apply(this, arguments);
        callback.apply(this, arguments);
        return result;
    };
}

async function refreshModels(node, { keepCurrent = false, silent = false } = {}) {
    const modelWidget = widgetByName(node, "model");
    if (!modelWidget) {
        return;
    }
    const host = (widgetByName(node, "ollama_host")?.value ?? "").trim();
    const notify = (severity, detail) => {
        if (!silent) {
            app.extensionManager?.toast?.add({ severity, summary: "Ollama", detail, life: 4000 });
        }
    };
    try {
        const response = await api.fetchApi(`/ollama_prompt_tools/models?host=${encodeURIComponent(host)}`);
        const data = await response.json();
        if (!data.models?.length) {
            console.warn("[OllamaPromptTools] model refresh failed:", data.error ?? "no model found");
            notify("warn", `No models found at ${data.host ?? host}`);
            return;
        }
        const values = [...data.models];
        if (keepCurrent && modelWidget.value && !values.includes(modelWidget.value)) {
            values.unshift(modelWidget.value);
        }
        modelWidget.options.values = values;
        if (!values.includes(modelWidget.value)) {
            modelWidget.value = values[0];
        }
        node.graph?.setDirtyCanvas?.(true, true);
        notify("success", `${data.models.length} model(s) from ${data.host}`);
    } catch (error) {
        console.warn("[OllamaPromptTools] model refresh failed:", error);
        notify("error", "Could not refresh the model list");
    }
}

app.registerExtension({
    name: "ComfyUI.OllamaPromptTools",
    async beforeRegisterNodeDef(nodeType, nodeData, app) {
        if (nodeData.name !== "OllamaGenerateText") {
            return;
        }

        const onNodeCreated = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function () {
            onNodeCreated?.apply(this, arguments);
            chainWidgetCallback(widgetByName(this, "task_preset"), (preset) => {
                applyPresetParameters(this, preset);
            });
            chainWidgetCallback(widgetByName(this, "ollama_host"), () => refreshModels(this));
            this.addWidget("button", "Refresh model list", null, () => refreshModels(this), { serialize: false });
            setTimeout(() => refreshModels(this, { keepCurrent: true, silent: true }), 0);
        };

        const onConfigure = nodeType.prototype.onConfigure;
        nodeType.prototype.onConfigure = function () {
            const result = onConfigure?.apply(this, arguments);
            setTimeout(() => refreshModels(this, { keepCurrent: true, silent: true }), 0);
            return result;
        };
    },
});
