/* Hand-written config.h for liblzma 5.4.5 compiled freestanding to wasm32.
   Encoders only: LZMA1 (the base of LZMA2) and LZMA2, CRC32/CRC64 checks,
   every match finder the presets use. No threads, no decoders, no BCJ/delta. */
#define HAVE_STDBOOL_H 1
#define HAVE_STDINT_H 1
#define HAVE_INTTYPES_H 1
#define HAVE__BOOL 1
#define HAVE_ENCODER_LZMA1 1
#define HAVE_ENCODER_LZMA2 1
#define HAVE_CHECK_CRC32 1
#define HAVE_CHECK_CRC64 1
#define HAVE_MF_HC3 1
#define HAVE_MF_HC4 1
#define HAVE_MF_BT2 1
#define HAVE_MF_BT3 1
#define HAVE_MF_BT4 1
#define NDEBUG 1
#define PACKAGE_NAME "liblzma"
#define PACKAGE_URL "https://tukaani.org/xz/"
#define PACKAGE_BUGREPORT ""
#define PACKAGE_VERSION "5.4.5"
