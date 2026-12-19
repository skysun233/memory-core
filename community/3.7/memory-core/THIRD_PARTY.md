# 第三方组件

完整安装包的 `vendor.zip` 保留原有依赖、包清单与所附许可。项目的 MIT 许可仅涵盖本项目源码。

- [BAAI/bge-large-zh-v1.5](https://huggingface.co/BAAI/bge-large-zh-v1.5) 的 GGUF Q8 量化模型，以及 [BAAI/bge-small-zh-v1.5](https://huggingface.co/BAAI/bge-small-zh-v1.5) 的 ONNX 量化模型。见 [FlagEmbedding](licenses/FlagEmbedding.txt)。
- 本地 GGUF 后端使用 [node-llama-cpp](https://github.com/withcatai/node-llama-cpp) 和 [llama.cpp](licenses/llama.cpp.txt)。各平台二进制包自带许可。
- WebAssembly 后端使用 [ONNX Runtime](licenses/onnxruntime.txt) 和 [Hugging Face Tokenizers](https://github.com/huggingface/tokenizers.js)。分词器许可位于 `vendor/node_modules/@huggingface/tokenizers/LICENSE`。

感谢 V4.4 作者授权整合关系模块及测试。所有运行时依赖的版本与文件以完整包中的实际内容为准。
