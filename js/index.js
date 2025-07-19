if (!navigator.gpu) {
	alert('Error: WebGPU not supported on your browser !')
	throw new Error('WebGPU not supported on your browser !');
}

const PRESENTATION_FORMAT = navigator.gpu.getPreferredCanvasFormat();

const FRAGMENT_SHADER = `
	@fragment
	fn main() -> @location(0) vec4<f32> {
		return vec4f(0, 1, 1, 1);
	}
`;

const VERTEX_SHADER = `
	struct Vertex {
		@location(0) position: vec2<f32>,
		@location(1) size: f32,
	};
 
	struct Uniforms {
		resolution: vec2f,
	};

	struct VertexOutput {
		@builtin(position) Position : vec4<f32>
	};

	const points = array<vec2<f32>, 6>(
		vec2<f32>(-1.0, -1.0),
		vec2<f32>( 1.0, -1.0),
		vec2<f32>(-1.0,  1.0),
		vec2<f32>(-1.0,  1.0),
		vec2<f32>( 1.0, -1.0),
		vec2<f32>( 1.0,  1.0),
	);

	@group(0) @binding(0) var<uniform> uni: Uniforms;
  
	@vertex
	fn main(
		vert: Vertex,
		@builtin(vertex_index) vNdx: u32
	) -> VertexOutput {
		var vertexOutput : VertexOutput;
		let pos = points[vNdx];

		vertexOutput.Position = vec4f(vert.position + pos * vert.size / uni.resolution, 0, 1);

		return vertexOutput;
	}
`;

const kNumPoints = 100;

function getRandomPoints() {
	const rand = (min, max) => min + Math.random() * (max - min);

	const vertexData = new Float32Array(kNumPoints * 3);
	for (let i = 0; i < kNumPoints; ++i) {
		const offset = i * 3;
		vertexData[offset + 0] = rand(-1, 1);
		vertexData[offset + 1] = rand(-1, 1);
		vertexData[offset + 2] = rand(1, 32);
	}

	return vertexData;
}

const radius = 0.9;
function getCirclePoints() {
	const vertexData = new Float32Array(kNumPoints * 3);
	for (let i = 0; i < kNumPoints; ++i) {
		const angle = i * 2 * Math.PI / kNumPoints;
		const offset = i * 3;
		vertexData[offset + 0] = Math.sin(angle) * radius;
		vertexData[offset + 1] = Math.cos(angle) * radius;
		vertexData[offset + 2] = 5;
	}

	return vertexData;
}

const devicePixelRatio = window.devicePixelRatio || 1;
const presentationSize = [
	canvas.clientWidth * devicePixelRatio,
	canvas.clientHeight * devicePixelRatio,
];
const sampleCount = 4;

(async () => {
	const adapter = await navigator.gpu.requestAdapter();
	if (!adapter) return;
	const device = await adapter.requestDevice();

	const canvas = document.getElementById('canvas');
	const context = canvas.getContext('webgpu');

	context.configure({
		device,
		format: PRESENTATION_FORMAT,
		alphaMode: 'opaque',
	});

	/**
	 * Pipeline
	 */
	const vertexShaderModule = device.createShaderModule({
		code: VERTEX_SHADER
	});
	console.log(await vertexShaderModule.getCompilationInfo());

	const fragmentShaderModule = device.createShaderModule({
		code: FRAGMENT_SHADER
	});
	console.log(await fragmentShaderModule.getCompilationInfo());

	const pipeline = device.createRenderPipeline({
		layout: 'auto',
		vertex: {
			module: vertexShaderModule,
			entryPoint: 'main',
			buffers: [{
				arrayStride: (2 + 1) * 4, // 3 floats, 4 bytes each
				stepMode: 'instance',
				attributes: [
					{ shaderLocation: 0, offset: 0, format: 'float32x2' },  // position
					{ shaderLocation: 1, offset: 8, format: 'float32' },  // size
				],
			}]
		},
		fragment: {
			module: fragmentShaderModule,
			entryPoint: 'main',
			targets: [
				{ format: PRESENTATION_FORMAT }
			]
		},
		primitive: {
			topology: 'triangle-list'
		},
		multisample: {
			count: sampleCount,
		},
	});

	/**
	 * Render
	 */
	const commandEncoder = device.createCommandEncoder();

	const uniformValues = new Float32Array(2);
	const uniformBuffer = device.createBuffer({
		size: uniformValues.byteLength,
		usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
	});
	const kResolutionOffset = 0;
	const resolutionValue = uniformValues.subarray(kResolutionOffset, kResolutionOffset + 2);

	const bindGroup = device.createBindGroup({
		layout: pipeline.getBindGroupLayout(0),
		entries: [
			{ binding: 0, resource: { buffer: uniformBuffer } },
		],
	});

	const texture = device.createTexture({
		size: presentationSize,
		sampleCount,
		format: PRESENTATION_FORMAT,
		usage: GPUTextureUsage.RENDER_ATTACHMENT,
	});
	const textureView = texture.createView();

	const renderPassDescriptor = {
		colorAttachments: [{
			view: textureView,
			resolveTarget: context.getCurrentTexture().createView(),
			clearValue: {
				r: 0,
				g: 0,
				b: 0,
				a: 1
			},
			loadOp: 'clear',
			storeOp: 'discard',
		}]
	};

	resolutionValue.set([texture.width, texture.height]);
	device.queue.writeBuffer(uniformBuffer, 0, uniformValues);

	const vertexData = getCirclePoints();
	console.log(vertexData);
	const vertexBuffer = device.createBuffer({
		size: vertexData.byteLength,
		usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST,
	});
	device.queue.writeBuffer(vertexBuffer, 0, vertexData);

	const pass = commandEncoder.beginRenderPass(renderPassDescriptor);
	pass.setPipeline(pipeline);
	pass.setVertexBuffer(0, vertexBuffer);
	pass.setBindGroup(0, bindGroup);
	pass.draw(6, kNumPoints);
	pass.end();

	device.queue.submit([commandEncoder.finish()]);
})();

