add_subdirectory(ts)

set(COMPILE_OPTIONS
    "-DWIN32_LEAN_AND_MEAN"
)

if(WATCH_MODE)
    list(APPEND COMPILE_OPTIONS
        "-DWATCH_MODE"
    )
endif()

win32_executable(TARGET_NAME installer
    FILES
        main.cpp main.rc
        Bindings/abort.cpp
        Bindings/DefaultInstallPath.cpp
        Bindings/exists.cpp
        Bindings/FindCommunity.cpp
        Bindings/log.cpp
        Bindings/OpenFile.cpp
        Bindings/OpenFolder.cpp
        Bindings/ParentExists.cpp
        Bindings/CloseRunningServer.cpp
        Bindings/validate.cpp
        Bindings/Lang.cpp
        Community/InstallCommunity.cpp

    COMPILE_OPTIONS
        "${COMPILE_OPTIONS}"
)

target_link_libraries(installer PRIVATE
        alx-home::webview
        alx-home::json
        alx-home::jsprocpp
        installer_resources
        vfrnav::common
        vfrnav::window
        Dwmapi
        Shell32
)

set(MAJOR_VERSION 1)
set(MINOR_VERSION 0)
set(REVISION 0)

set(VERSION ${MAJOR_VERSION}.${MINOR_VERSION}.${REVISION})

add_dependencies(installer upx)

# Ensure installer depends on WASM build output
add_dependencies(installer vfrnav_comm_wasm)

set_target_properties(installer PROPERTIES VERSION ${MAJOR_VERSION})
set_target_properties(installer PROPERTIES SOVERSION ${MAJOR_VERSION}.${MINOR_VERSION})
set_target_properties(installer PROPERTIES OUTPUT_NAME "msfs2024-vfrnav_installer")

if(NOT CMAKE_BUILD_TYPE STREQUAL "Debug")
    add_custom_command(TARGET installer POST_BUILD
        COMMAND ${CMAKE_COMMAND} -E copy_if_different $<TARGET_FILE:installer> $<TARGET_FILE_DIR:installer>/msfs2024-vfrnav_installer_uncompressed.exe
        COMMAND $<TARGET_FILE:upx> --best --lzma $<TARGET_FILE:installer>
        COMMENT "Zipping executable (may takes some times...)"
        VERBATIM
    )
endif()

target_link_libraries(installer PRIVATE
    alx-home::windows
    vfrnav_json_instantiations
)

# PACKAGER
if(WATCH_MODE)
    package(TARGET_NAME installer_resources
            Z_RESOURCES
        SERVER_BIN ${CMAKE_BINARY_DIR}/server/msfs2024-vfrnav_server.exe
            RESOURCES
        WASM_STORAGE "${VFRNAV_COMM_WASM_STAGING_FILE}"
    )
else()
    package(TARGET_NAME installer_resources
            Z_RESOURCES
        SERVER_BIN ${CMAKE_BINARY_DIR}/server/msfs2024-vfrnav_server.exe
            APP_RESOURCES
        EMBEDED_RESOURCES installer_app
        EFB_RESOURCES vfrnav_efb_msfs
        TABLET_RESOURCES efb_tablet_panel
            RESOURCES
        EFB_THUMBNAIL ${CMAKE_SOURCE_DIR}/PackageDefinitions/alexhome-msfs2024-vfrnav/ContentInfo/Thumbnail.jpg
        EFB_RELEASE_NOTE ${CMAKE_SOURCE_DIR}/vfrnav_efb/EFB/release_notes.json
        EFB_PANEL_SPB "${TABLET_PANEL_SPB}"
        WASM_STORAGE "${VFRNAV_COMM_WASM_STAGING_FILE}"
    )

    # The panel tree is staged by an always-run custom target; order packaging after it.
    add_dependencies(installer_resources efb_tablet_panel efb_tablet_panel_spb)
endif()

# add_subdirectory(Wrapper/)