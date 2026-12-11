#ifdef NITRO_UI_DEV_TOOLS

#include "BlobSink.hpp"

#include "Channel.hpp"
#include "Core.hpp"

namespace margelo::nitro::dev::debugger {

std::shared_ptr<BlobSink> makeBlobSink(Core& core) {
  return std::make_shared<ChannelBlobSink<Core>>(core);
}

} // namespace margelo::nitro::dev::debugger

#endif
