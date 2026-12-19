/*
 * SPDX-License-Identifier: (GNU General Public License v3.0 only)
 * Copyright (c) 2026 Alexandre GARCIN
 */

#include "../Server/WebSockets/EFBConnections.h"
#include <catch2/catch_test_macros.hpp>
#include <json/json.inl>

namespace {
struct Socket {
   std::vector<ws::Proxy> messages_{};
   void                   VDispatchMessage(std::size_t id, ws::Message message) {
      messages_.push_back({.id_ = id, .content_ = std::move(message)});
   }
};

ws::msg::ExportPdfs
Batch() {
   return {.pdfs_ = {{.name_ = "Chart.pdf", .id_ = "chart-id", .num_blobs_ = 2}}};
}
}  // namespace

TEST_CASE("Uploads reach every EFB while ordinary queries use one", "[efb][upload]") {
   EFBConnections<Socket> connections;
   auto                   first  = std::make_shared<Socket>();
   auto                   second = std::make_shared<Socket>();
   connections.Add(10, first);
   connections.Add(20, second);

   ws::msg::ExportNav nav;
   nav.data_.push_back({.id_ = 7, .name_ = "LFPO - LFOX"});
   nav.deviation_preset_ = "Compass";
   connections.Send(100, nav);
   connections.Send(100, Batch());
   connections.Send(100, ws::msg::PdfBlob{.document_ = 0, .id_ = 0, .data_ = "JVBERi0="});
   connections.Send(100, ws::msg::PdfBlob{.document_ = 0, .id_ = 1, .data_ = "ZW9m"});

   REQUIRE(first->messages_.size() == 4);
   REQUIRE(second->messages_.size() == 4);
   for (std::size_t i = 0; i < first->messages_.size(); ++i) {
      CHECK(js::Stringify(first->messages_[i]) == js::Stringify(second->messages_[i]));
   }
   CHECK(
     std::get<ws::msg::ExportNav>(second->messages_[0].content_).data_[0].name_ == "LFPO - LFOX"
   );
   CHECK(
     std::get<ws::msg::ExportNav>(second->messages_[0].content_).deviation_preset_ == "Compass"
   );
   CHECK(std::get<ws::msg::PdfBlob>(second->messages_[2].content_).data_ == "JVBERi0=");
   CHECK(std::get<ws::msg::PdfBlob>(second->messages_[3].content_).id_ == 1);

   connections.Send(100, ws::msg::GetFuel{});
   CHECK(first->messages_.size() == 5);
   CHECK(second->messages_.size() == 4);
   connections.Remove(10);
   CHECK(connections.Primary() == second);
   connections.Send(100, ws::msg::GetFuel{});
   CHECK(second->messages_.size() == 5);
   connections.Remove(20);
   CHECK(connections.Empty());
}

TEST_CASE(
  "PDF completion waits for all recipients and rejects stale acknowledgements",
  "[efb][pdf]"
) {
   EFBConnections<Socket> connections;
   auto                   first  = std::make_shared<Socket>();
   auto                   second = std::make_shared<Socket>();
   connections.Add(10, first);
   connections.Add(20, second);
   connections.Send(100, Batch());
   auto const old_token = first->messages_.back().id_;
   REQUIRE(old_token > 2);
   CHECK_FALSE(connections.Processed(10, old_token));
   CHECK_FALSE(connections.Processed(10, old_token));
   CHECK_FALSE(connections.Processed(30, old_token));
   CHECK(connections.Processed(20, old_token) == 100);
   CHECK_FALSE(connections.Processed(20, old_token));

   connections.Send(100, Batch());
   auto const token = first->messages_.back().id_;
   REQUIRE(token != old_token);
   CHECK_FALSE(connections.Processed(10, old_token));
   CHECK_FALSE(connections.Processed(20, old_token));
   CHECK_FALSE(connections.Processed(20, token));
   CHECK(connections.Processed(10, token) == 100);
}

TEST_CASE(
  "PDF batches snapshot recipients and keep simultaneous requesters separate",
  "[efb][pdf]"
) {
   EFBConnections<Socket> connections;
   auto                   first  = std::make_shared<Socket>();
   auto                   second = std::make_shared<Socket>();
   connections.Add(10, first);
   connections.Send(100, Batch());
   auto const first_token = first->messages_.back().id_;
   connections.Add(20, second);
   connections.Send(100, ws::msg::PdfBlob{.data_ = "first"});
   REQUIRE(second->messages_.empty());
   connections.Send(200, Batch());
   auto const second_token = first->messages_.back().id_;
   CHECK(first_token != second_token);
   connections.Send(200, ws::msg::PdfBlob{.data_ = "second"});
   CHECK(second->messages_.size() == 2);
   CHECK(std::get<ws::msg::PdfBlob>(second->messages_.back().content_).data_ == "second");
   CHECK(connections.Processed(10, first_token) == 100);
   CHECK_FALSE(connections.Processed(10, second_token));
   CHECK(connections.Processed(20, second_token) == 200);
}

TEST_CASE("Interrupted PDF uploads cannot report success or contaminate retries", "[efb][pdf]") {
   EFBConnections<Socket> connections;
   auto                   first  = std::make_shared<Socket>();
   auto                   second = std::make_shared<Socket>();
   connections.Add(10, first);
   connections.Add(20, second);
   connections.Send(100, Batch());
   auto const token = first->messages_.back().id_;
   connections.Remove(20);
   connections.Send(100, ws::msg::PdfBlob{.data_ = "remaining"});
   CHECK(std::get<ws::msg::PdfBlob>(first->messages_.back().content_).data_ == "remaining");
   CHECK_FALSE(connections.Processed(10, token));
   connections.Send(100, Batch());
   auto const retry = first->messages_.back().id_;
   CHECK(connections.Processed(10, retry) == 100);
   connections.Send(100, Batch());
   auto const abandoned = first->messages_.back().id_;
   connections.RemoveRequester(100);
   CHECK_FALSE(connections.Processed(10, abandoned));
}

TEST_CASE(
  "Disconnecting an acknowledged EFB does not fail the remaining recipients",
  "[efb][pdf]"
) {
   EFBConnections<Socket> connections;
   auto                   first  = std::make_shared<Socket>();
   auto                   second = std::make_shared<Socket>();
   connections.Add(10, first);
   connections.Add(20, second);
   connections.Send(100, Batch());
   auto const token = first->messages_.back().id_;
   CHECK_FALSE(connections.Processed(10, token));
   connections.Remove(10);
   CHECK(connections.Processed(20, token) == 100);
}
