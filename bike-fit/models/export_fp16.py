"""RTMPose-m (body7, Halpe-26, 256x192) as the page loads it: float32 weights stored as float16 behind a Cast.

python3 export_fp16.py end2end.onnx rtmpose-m-halpe26-256x192-fp16.onnx

The source is OpenMMLab's ONNX release (Apache-2.0):
https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/rtmpose-m_simcc-body7_pt-body7-halpe26_700e-256x192-4d3e73dd_20230605.zip
"""
import onnx, numpy as np, sys
from onnx import numpy_helper as nh, helper as h, TensorProto as TP
src,dst=sys.argv[1:3]; m=onnx.load(src); g=m.graph; add=[]
for t in list(g.initializer):
    a=nh.to_array(t)
    if a.dtype==np.float32 and a.size>16:
        assert np.abs(a).max()<65504, t.name
        q=nh.from_array(a.astype(np.float16),t.name+'_h'); g.initializer.remove(t); g.initializer.append(q); add.append(h.make_node('Cast',[q.name],[t.name],to=TP.FLOAT))
for n in [n for n in g.node if n.op_type=='HardSigmoid']:      # clip(alpha x + beta, 0, 1), written out: webgpu-kit has no HardSigmoid
    a={q.name:q.f for q in n.attribute}; i=list(g.node).index(n); p=n.output[0]
    for k,v in (('a',a.get('alpha',.2)),('b',a.get('beta',.5)),('lo',0.),('hi',1.)): g.initializer.append(nh.from_array(np.array(v,np.float32),f'{p}_{k}'))
    g.node.remove(n)
    for j,q in enumerate((h.make_node('Mul',[n.input[0],p+'_a'],[p+'_m']),h.make_node('Add',[p+'_m',p+'_b'],[p+'_s']),h.make_node('Clip',[p+'_s',p+'_lo',p+'_hi'],[p]))): g.node.insert(i+j,q)
for i,n in enumerate(add): g.node.insert(i,n)
for i in list(g.input): i.type.tensor_type.shape.dim[0].dim_value=1
onnx.checker.check_model(m); onnx.save(m,dst)
