# Data license

The digit images in this folder, and the ready-trained network weights derived from them, are
**not** covered by the MIT license of the tutorial's code. They are distributed under the
**Creative Commons Attribution-ShareAlike 3.0** license (CC BY-SA 3.0):
<https://creativecommons.org/licenses/by-sa/3.0/>

## Source and attribution

The images come from the **MNIST database of handwritten digits** by
**Yann LeCun, Corinna Cortes and Christopher J.C. Burges**
(<http://yann.lecun.com/exdb/mnist/>), which is published under CC BY-SA 3.0.

## Files and changes

| File | What it is | Changes made to the original |
| --- | --- | --- |
| `train-images.u8.gz`, `train-labels.u8.gz` | 10,000 training images and their labels | A subset of the official MNIST training set: 1,000 images per digit, chosen with a fixed random seed (42) and shuffled. Stored as raw bytes (784 per image) and compressed with gzip. |
| `test-images.u8.gz`, `test-labels.u8.gz` | 2,000 test images and their labels | The same, from the official MNIST test set: 200 images per digit. |
| `pretrained-784-32-10.f32.gz` | The ready-trained network's weights | Not images: the weights of a neural network trained on all 60,000 official MNIST training images, each shifted by up to ±2 pixels. Stored as 32-bit floating-point numbers and compressed with gzip. |
| `manifest.json` | Sizes, checksums and training settings of the files above | — |

All files were produced by the scripts `scripts/prepare-data.mjs` and
`scripts/train-pretrained.mjs` in this repository, from the four original MNIST files.

## ShareAlike

If you share these files, or files you derive from them, you must credit the MNIST authors as
above, link to the license, say what you changed, and distribute your version under the same
license (CC BY-SA 3.0 or a compatible license).
