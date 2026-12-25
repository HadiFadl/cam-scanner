import { enhance } from "./tone";
import { refinePaper } from "./paper";
self.onmessage = ({ data: { image, mode, refine, cropped } }) => {
  const output = refine ? refinePaper(image) : image;
  if (mode && mode !== "Original")
    enhance(output.data, output.width, output.height, mode, cropped);
  self.postMessage(output, { transfer: [output.data.buffer] });
};
