include(FetchContent)

if(BUILD_TESTING)
    FetchContent_Declare(
        Catch2
        GIT_REPOSITORY https://github.com/catchorg/Catch2.git
        GIT_TAG v3.5.2
        GIT_SHALLOW TRUE
    )
    FetchContent_MakeAvailable(Catch2)
    list(APPEND CMAKE_MODULE_PATH "${catch2_SOURCE_DIR}/extras")
    include(Catch)
endif()

list(APPEND CMAKE_MODULE_PATH "${CMAKE_SOURCE_DIR}/cmake/modules")

find_package(MSFS_SDK MODULE REQUIRED)

message(STATUS "Fetching alx-home::ts-utils")
FetchContent_Declare(
    ts_utils
    GIT_REPOSITORY https://github.com/alx-home/ts-utils
    GIT_TAG f524c220fc853781aef6878297af2f05b1139bbd
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::build_tools")
FetchContent_Declare(
    build_tools
    GIT_REPOSITORY https://github.com/alx-home/build_tools
    GIT_TAG 1f1e02c3fc849fae1860a5b49e2c306b03a89a0f
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::cpp_utils")
FetchContent_Declare(
    cpp_utils
    GIT_REPOSITORY https://github.com/alx-home/cpp_utils
    GIT_TAG 08f1a00c81d72129cbecfc1ddc04c46e7f9334ad
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::webview")
FetchContent_Declare(
    webview
    GIT_REPOSITORY https://github.com/alx-home/webview
    GIT_TAG 44d1657742f2006a2c011df856e7c6d119eec756
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::json")
FetchContent_Declare(
    json
    GIT_REPOSITORY https://github.com/alx-home/json
    GIT_TAG 7aeebab8b6c45314532a6a4df3c3d3f5cfb66de2
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::jsprocpp")
FetchContent_Declare(
    promise
    GIT_REPOSITORY https://github.com/alx-home/JSProCpp
    GIT_TAG 0748263682232207a2a5f0aaba0895ffbe39e8d6
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::jspronet")
FetchContent_Declare(
    jspronet
    GIT_REPOSITORY https://github.com/alx-home/JSProNet.git
    GIT_TAG 0fff36d0f9357387ff76e1b66f4a0ce6ebf620a0
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching alx-home::windows")
FetchContent_Declare(
    windows
    GIT_REPOSITORY https://github.com/alx-home/windows
    GIT_TAG bd394cebc8987820a60d9abd1869d7a595e67f5d
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching upx...")
FetchContent_Declare(
    upx
    GIT_REPOSITORY https://github.com/upx/upx.git
    GIT_TAG v5.3.0
    GIT_SHALLOW TRUE
    GIT_PROGRESS TRUE
)

message(STATUS "Fetching zlib...")
FetchContent_Declare(
    zlib
    GIT_REPOSITORY https://github.com/madler/zlib.git
    GIT_TAG v1.3.1
    GIT_SHALLOW TRUE
    GIT_PROGRESS TRUE
)

FetchContent_MakeAvailable(zlib)

# @TODO first configure failed...
set(UPX_CONFIG_CMAKE_DISABLE_TEST ON)
# UPX prefers its persisted option cache, even on subsequent reconfigurations.
set(UPX_CACHE_VALUE_UPX_CONFIG_CMAKE_DISABLE_TEST ON)
set(JSPRONET_BUILD_TESTS ${BUILD_TESTING})
FetchContent_MakeAvailable(upx build_tools cpp_utils windows promise jspronet json webview ts_utils)

