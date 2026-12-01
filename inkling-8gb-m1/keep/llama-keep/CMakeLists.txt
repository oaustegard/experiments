# copy this directory to llama.cpp/tools/keep and add `add_subdirectory(keep)` to tools/CMakeLists.txt
set(TARGET llama-keep)
add_executable(${TARGET} keep.cpp)
target_include_directories(${TARGET} PRIVATE ${PROJECT_SOURCE_DIR}/src)
target_link_libraries(${TARGET} PRIVATE llama ggml ${CMAKE_THREAD_LIBS_INIT})
target_compile_features(${TARGET} PRIVATE cxx_std_17)
